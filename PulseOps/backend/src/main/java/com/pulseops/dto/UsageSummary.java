package com.pulseops.dto;

import java.math.BigDecimal;
import java.util.List;

public record UsageSummary(long totalRequests, long totalErrors, double errorRate,
                           Double averageP95Ms, BigDecimal totalCostUsd, int recordCount,
                           int duplicateRecordsRemoved, int invalidCostRecords,
                           int missingLatencyRecords, List<String> dataQualityIssues) {}
