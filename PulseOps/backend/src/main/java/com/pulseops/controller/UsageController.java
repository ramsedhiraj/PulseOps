package com.pulseops.controller;

import com.pulseops.dto.UsageSummary;
import com.pulseops.model.UsageRecord;
import com.pulseops.service.UsageService;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api")
public class UsageController {
    private final UsageService usageService;

    public UsageController(UsageService usageService) {
        this.usageService = usageService;
    }

    @GetMapping("/usage")
    public List<UsageRecord> usage(@RequestParam(required = false) String service) {
        return usageService.getRecords(service);
    }

    @GetMapping("/usage/summary")
    public UsageSummary summary(@RequestParam(required = false) String service) {
        return usageService.getSummary(service);
    }

    @GetMapping("/usage/services")
    public List<String> services() {
        return usageService.getServices();
    }

    @GetMapping("/usage/quality")
    public List<String> quality() {
        return usageService.getQualityIssues();
    }
}
