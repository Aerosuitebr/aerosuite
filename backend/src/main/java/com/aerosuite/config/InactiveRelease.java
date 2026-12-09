package com.aerosuite.config;

import io.quarkus.scheduler.Scheduled;
import io.quarkus.scheduler.ScheduledExecution;
import jakarta.enterprise.context.ApplicationScoped;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;

@ApplicationScoped
public class InactiveRelease implements Scheduled.SkipPredicate {
    private static final String SLOT = System.getenv("AEROSUITE_RELEASE_SLOT");
    private static final Path ACTIVE_SLOT = Path.of("/release-state/active-slot");

    public static boolean managed() {
        return SLOT != null && !SLOT.isBlank();
    }

    public static boolean inactive() {
        if (!managed()) {
            return false;
        }
        try {
            return !SLOT.equals(Files.readString(ACTIVE_SLOT).strip());
        } catch (IOException e) {
            return true;
        }
    }

    @Override
    public boolean test(ScheduledExecution execution) {
        return inactive();
    }
}
