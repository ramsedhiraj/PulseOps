package com.pulseops.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.pulseops.dto.UsageSummary;
import com.pulseops.model.UsageRecord;
import jakarta.annotation.PostConstruct;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Service;

import java.io.InputStream;
import java.math.BigDecimal;
import java.text.Normalizer;
import java.util.*;
import java.util.stream.Collectors;

@Service
public class UsageService {
    private final ObjectMapper mapper;
    private List<UsageRecord> records = List.of();
    private int duplicatesRemoved;
    private int invalidCostRecords;
    private int missingLatencyRecords;
    private List<String> qualityIssues = List.of();

    public UsageService(ObjectMapper mapper) {
        this.mapper = mapper;
    }

    @PostConstruct
    void load() {
        try (InputStream input = new ClassPathResource("service-usage.json").getInputStream()) {
            List<UsageRecord> source = mapper.readValue(input, new TypeReference<>() {});
            initialize(source);
        } catch (Exception exception) {
            throw new IllegalStateException("Unable to load service-usage.json", exception);
        }
    }

    // Package-private to make ingestion behavior directly testable without a Spring context.
    void initialize(List<UsageRecord> source) {
        List<UsageRecord> safeSource = source == null ? List.of()
                : source.stream().filter(Objects::nonNull).toList();

        // Deduplicate source records BEFORE normalization: case variants are not exact duplicates.
        LinkedHashSet<UsageRecord> exactSourceRecords = new LinkedHashSet<>(safeSource);
        duplicatesRemoved = safeSource.size() - exactSourceRecords.size();

        records = exactSourceRecords.stream()
                .map(record -> new UsageRecord(normalizeService(record.service()), record.date(),
                        record.region(), record.requests(), record.errors(), record.p95Ms(), record.costUsd()))
                .sorted(Comparator.comparing(UsageRecord::date, Comparator.nullsLast(Comparator.naturalOrder()))
                        .thenComparing(UsageRecord::service, Comparator.nullsLast(Comparator.naturalOrder()))
                        .thenComparing(UsageRecord::region, Comparator.nullsLast(Comparator.naturalOrder())))
                .toList();

        invalidCostRecords = (int) records.stream()
                .filter(record -> record.costUsd() != null && record.costUsd().signum() < 0).count();
        missingLatencyRecords = (int) records.stream().filter(record -> record.p95Ms() == null).count();

        Map<String, Long> originalLabels = exactSourceRecords.stream()
                .filter(record -> record.service() != null)
                .collect(Collectors.groupingBy(UsageRecord::service, TreeMap::new, Collectors.counting()));
        Set<String> normalizedLabels = originalLabels.keySet().stream()
                .map(UsageService::normalizeService).collect(Collectors.toSet());
        boolean labelsNormalized = originalLabels.keySet().stream()
                .anyMatch(label -> !label.equals(normalizeService(label)));

        List<String> issues = new ArrayList<>();
        if (duplicatesRemoved > 0) {
            issues.add(duplicatesRemoved + " exact duplicate record(s) removed during ingestion.");
        }
        if (labelsNormalized) {
            issues.add("Service labels were normalized (trimmed and case-folded); "
                    + normalizedLabels.size() + " canonical services remain.");
        }
        if (missingLatencyRecords > 0) {
            String details = records.stream()
                    .filter(record -> record.p95Ms() == null)
                    .map(record -> record.service() + " (" + record.date() + ")")
                    .collect(Collectors.joining(", "));
            issues.add(missingLatencyRecords + " record(s) have missing p95 latency; values remain null: " + details + ".");
        }
        if (invalidCostRecords > 0) {
            String details = records.stream()
                    .filter(record -> record.costUsd() != null && record.costUsd().signum() < 0)
                    .map(record -> record.service() + " (" + record.date() + ", $" + record.costUsd().toPlainString() + ")")
                    .collect(Collectors.joining(", "));
            issues.add(invalidCostRecords + " record(s) have negative cost; excluded from financial totals: " + details + ".");
        }
        List<UsageRecord> suspiciousPayments = records.stream()
                .filter(record -> record.service().equals("payments-api") && record.requests() > 300_000)
                .toList();
        if (!suspiciousPayments.isEmpty()) {
            String details = suspiciousPayments.stream()
                    .map(record -> record.date() + " (" + record.requests() + " requests)")
                    .collect(Collectors.joining(", "));
            issues.add(suspiciousPayments.size() + " unusually high payments-api volume record(s) flagged for review ("
                    + details + "); source service assignment was retained.");
        }
        qualityIssues = List.copyOf(issues);
    }

    int getDuplicatesRemoved() {
        return duplicatesRemoved;
    }

    public static String normalizeService(String value) {
        if (value == null || value.isBlank()) return "unknown";
        return Normalizer.normalize(value.trim(), Normalizer.Form.NFKC).toLowerCase(Locale.ROOT);
    }

    public List<UsageRecord> getRecords(String service) {
        if (service == null || service.isBlank()) return records;
        String normalized = normalizeService(service);
        return records.stream().filter(record -> record.service().equals(normalized)).toList();
    }

    public List<String> getServices() {
        return records.stream().map(UsageRecord::service).distinct().sorted().toList();
    }

    public List<String> getQualityIssues() {
        return qualityIssues;
    }

    public UsageSummary getSummary(String service) {
        List<UsageRecord> selected = getRecords(service);
        long requests = selected.stream().mapToLong(UsageRecord::requests).sum();
        long errors = selected.stream().mapToLong(UsageRecord::errors).sum();
        double errorRate = requests == 0 ? 0.0 : (double) errors / requests * 100.0;

        OptionalDouble average = selected.stream().map(UsageRecord::p95Ms)
                .filter(Objects::nonNull).mapToLong(Long::longValue).average();
        Double averageLatency = average.isPresent() ? average.getAsDouble() : null;
        BigDecimal validCost = selected.stream().map(UsageRecord::costUsd)
                .filter(Objects::nonNull).filter(cost -> cost.signum() >= 0)
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        int selectedNegativeCosts = (int) selected.stream()
                .filter(record -> record.costUsd() != null && record.costUsd().signum() < 0).count();
        int selectedMissingLatency = (int) selected.stream().filter(record -> record.p95Ms() == null).count();

        List<String> selectedIssues = new ArrayList<>();
        if (selectedNegativeCosts > 0) {
            selectedIssues.add(selectedNegativeCosts + " selected record(s) have negative cost excluded from total cost.");
        }
        if (selectedMissingLatency > 0) {
            selectedIssues.add(selectedMissingLatency + " selected record(s) have missing p95 latency.");
        }
        if (selected.stream().anyMatch(record -> record.service().equals("payments-api")
                && record.requests() > 300_000)) {
            selectedIssues.add("Unusually high payments-api volume detected; source service label retained for investigation.");
        }

        return new UsageSummary(requests, errors, errorRate, averageLatency, validCost,
                selected.size(), (service == null || service.isBlank()) ? duplicatesRemoved : 0,
                selectedNegativeCosts, selectedMissingLatency, selectedIssues);
    }
}
