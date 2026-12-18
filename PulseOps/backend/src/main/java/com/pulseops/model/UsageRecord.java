package com.pulseops.model;

import com.fasterxml.jackson.annotation.JsonAlias;
import java.math.BigDecimal;
import java.time.LocalDate;

public record UsageRecord(
        String service,
        LocalDate date,
        String region,
        long requests,
        long errors,
        @JsonAlias("p95_ms") Long p95Ms,
        @JsonAlias("cost_usd") BigDecimal costUsd) {
}
