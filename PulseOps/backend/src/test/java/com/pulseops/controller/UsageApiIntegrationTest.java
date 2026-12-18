package com.pulseops.controller;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.web.servlet.MockMvc;

import static org.hamcrest.Matchers.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
class UsageApiIntegrationTest {
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper mapper;

    @Test
    void servesNormalizedDatasetAndSummary() throws Exception {
        mvc.perform(get("/api/usage"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(240)))
                .andExpect(jsonPath("$[0].service", is("auth-api")))
                .andExpect(jsonPath("$[0].p95Ms", notNullValue()));

        mvc.perform(get("/api/usage/summary"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.recordCount", is(240)))
                .andExpect(jsonPath("$.totalRequests", is(44817354)))
                .andExpect(jsonPath("$.totalErrors", is(168255)))
                .andExpect(jsonPath("$.errorRate", closeTo(0.37542377, 0.0001)))
                .andExpect(jsonPath("$.totalCostUsd", closeTo(16860.28, 0.001)))
                .andExpect(jsonPath("$.duplicateRecordsRemoved", is(1)))
                .andExpect(jsonPath("$.invalidCostRecords", is(1)))
                .andExpect(jsonPath("$.missingLatencyRecords", is(2)));
    }

    @Test
    void filtersUsingNormalizedServiceNames() throws Exception {
        mvc.perform(get("/api/usage").param("service", "Payments-API"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(31)))
                .andExpect(jsonPath("$[*].service", everyItem(is("payments-api"))));
    }

    @Test
    void exposesDataQualityIssuesAndPreservesNullLatency() throws Exception {
        String response = mvc.perform(get("/api/usage"))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        JsonNode records = mapper.readTree(response);
        boolean containsNullLatency = false;
        for (JsonNode record : records) {
            if (record.path("p95Ms").isNull()) containsNullLatency = true;
        }
        org.junit.jupiter.api.Assertions.assertTrue(containsNullLatency);

        mvc.perform(get("/api/usage/quality"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(greaterThanOrEqualTo(4))))
                .andExpect(jsonPath("$", hasItem(containsString("negative cost"))))
                .andExpect(jsonPath("$", hasItem(containsString("retained"))));
    }

    @Test
    void listsCanonicalServicesAndHandlesUnknownFilter() throws Exception {
        mvc.perform(get("/api/usage/services"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(8)))
                .andExpect(jsonPath("$", contains(
                        "auth-api", "ledger", "media-resize", "notifications",
                        "payments-api", "reports", "search", "web-gateway")));

        mvc.perform(get("/api/usage").param("service", "nonexistent-service"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(0)));

        mvc.perform(get("/api/usage/summary").param("service", "nonexistent-service"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.recordCount", is(0)))
                .andExpect(jsonPath("$.totalRequests", is(0)))
                .andExpect(jsonPath("$.totalCostUsd", is(0)))
                .andExpect(jsonPath("$.averageP95Ms", nullValue()));
    }

    @Test
    void sortsRecordsChronologicallyAndCountsExactNullLatencies() throws Exception {
        String response = mvc.perform(get("/api/usage"))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        JsonNode records = mapper.readTree(response);
        String previousDate = "";
        int nullLatencyCount = 0;
        for (JsonNode record : records) {
            String date = record.path("date").asText();
            org.junit.jupiter.api.Assertions.assertTrue(date.compareTo(previousDate) >= 0,
                    "Records must be sorted chronologically: " + previousDate + " > " + date);
            previousDate = date;
            if (record.path("p95Ms").isNull()) nullLatencyCount++;
        }
        org.junit.jupiter.api.Assertions.assertEquals(2, nullLatencyCount);
    }
}
