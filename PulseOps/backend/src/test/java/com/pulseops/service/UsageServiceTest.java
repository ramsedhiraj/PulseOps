package com.pulseops.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.pulseops.model.UsageRecord;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class UsageServiceTest {
    private static final LocalDate DAY = LocalDate.parse("2026-10-01");

    private UsageService service(List<UsageRecord> records) {
        UsageService service = new UsageService(new ObjectMapper().findAndRegisterModules());
        service.initialize(records);
        return service;
    }

    private UsageRecord record(String service, long requests, Long p95, String cost) {
        return new UsageRecord(service, DAY, "ap-south-1", requests, 2, p95,
                cost == null ? null : new BigDecimal(cost));
    }

    @Test
    void removesOnlyExactSourceDuplicatesBeforeNormalizingLabels() {
        UsageRecord original = record("payments-api", 100, 20L, "1.00");
        UsageRecord caseVariant = record("Payments-API", 100, 20L, "1.00");
        UsageService service = service(List.of(original, original, caseVariant));

        assertEquals(1, service.getDuplicatesRemoved());
        assertEquals(2, service.getRecords(null).size());
        assertEquals(List.of("payments-api"), service.getServices());
    }

    @Test
    void normalizesWhitespaceCaseAndUnicodeConsistently() {
        assertEquals("payments-api", UsageService.normalizeService(" Payments-API "));
        assertEquals("auth-api", UsageService.normalizeService("AUTH-API"));
        assertEquals("unknown", UsageService.normalizeService("  "));
    }

    @Test
    void keepsMissingLatencyNullAndExcludesItFromAverage() {
        UsageService service = service(List.of(
                record("auth-api", 100, null, "2.00"),
                record("auth-api", 100, 80L, "3.00")));

        assertNull(service.getRecords("AUTH-API").get(0).p95Ms());
        assertEquals(80.0, service.getSummary("auth-api").averageP95Ms(), 0.0001);
        assertEquals(1, service.getSummary("auth-api").missingLatencyRecords());
    }

    @Test
    void excludesNegativeCostsFromTotalsAndReportsThem() {
        UsageService service = service(List.of(
                record("search", 100, 50L, "12.50"),
                record("search", 100, 60L, "-130.28")));

        assertEquals(new BigDecimal("12.50"), service.getSummary("search").totalCostUsd());
        assertEquals(1, service.getSummary("search").invalidCostRecords());
        assertTrue(service.getQualityIssues().stream().anyMatch(issue -> issue.contains("negative cost")));
    }

    @Test
    void filtersServiceNamesWithoutCaseSensitivity() {
        UsageService service = service(List.of(record("Payments-API", 100, 20L, "1.00")));
        assertEquals(1, service.getRecords(" PAYMENTS-api ").size());
    }

    @Test
    void sortsRecordsChronologicallyForChartsAndTables() {
        UsageRecord later = new UsageRecord("ledger", DAY.plusDays(2), "ap-south-1", 10, 0, 10L, BigDecimal.ONE);
        UsageRecord earlier = new UsageRecord("ledger", DAY, "ap-south-1", 10, 0, 10L, BigDecimal.ONE);
        UsageService service = service(List.of(later, earlier));
        assertEquals(DAY, service.getRecords(null).get(0).date());
    }

    @Test
    void handlesEmptyDatasetAndUnknownServiceSafely() {
        UsageService empty = service(List.of());
        assertTrue(empty.getRecords(null).isEmpty());
        assertTrue(empty.getServices().isEmpty());
        assertEquals(0, empty.getSummary(null).totalRequests());
        assertNull(empty.getSummary(null).averageP95Ms());
        assertEquals(BigDecimal.ZERO, empty.getSummary(null).totalCostUsd());

        UsageService populated = service(List.of(record("auth-api", 100, 50L, "5.00")));
        assertTrue(populated.getRecords("unknown-service").isEmpty());
        assertEquals(0, populated.getSummary("unknown-service").recordCount());
        assertNull(populated.getSummary("unknown-service").averageP95Ms());
        assertEquals(0, populated.getSummary("unknown-service").duplicateRecordsRemoved());
    }

    @Test
    void ignoresNullElementsAndSortsNullDatesLast() {
        UsageRecord nullDate = new UsageRecord("auth-api", null, "ap-south-1", 10, 0, 15L, BigDecimal.ONE);
        UsageRecord dated = new UsageRecord("auth-api", DAY, "ap-south-1", 10, 0, 15L, BigDecimal.ONE);
        UsageService service = service(java.util.Arrays.asList(nullDate, null, dated));
        assertEquals(2, service.getRecords(null).size());
        assertEquals(DAY, service.getRecords(null).get(0).date());
        assertNull(service.getRecords(null).get(1).date());
    }
}
