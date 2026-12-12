package com.example.spendwise;

import jakarta.validation.constraints.*;
import java.math.BigDecimal;
import java.time.LocalDate;

public final class Models {
    private Models() {}

    public enum Type { INCOME, EXPENSE }
    public record Account(long id, String name, String email) {}
    public record Signup(@NotBlank @Size(max=100) String name,
        @NotBlank @Email @Size(max=255) String email,
        @NotNull @Size(min=8, max=72) String password) {}
    public record CategoryInput(@NotBlank @Size(max=60) String name, @NotNull Type type) {}
    public record Category(long id, String name, Type type) {}
    public record TransactionInput(@NotNull Type type, @NotNull @Positive Long categoryId,
        @NotNull @DecimalMin("0.01") @Digits(integer=10, fraction=2) BigDecimal amount,
        @NotNull LocalDate date, @Size(max=250) String description) {}
    public record Entry(long id, String type, long categoryId, String category, String amount,
        LocalDate date, String description) {}
    public record BudgetInput(@NotNull @Positive Long categoryId, @NotBlank String month,
        @NotNull @DecimalMin("0.01") @Digits(integer=10, fraction=2) BigDecimal monthlyLimit) {}
    public record Budget(long id, long categoryId, String category, String month,
        String monthlyLimit, String spent, String remaining, String status) {}
    public record Monthly(String month, String income, String expenses, String balance, long transactions) {}
    public record Breakdown(long categoryId, String category, String amount) {}
    public record GoalInput(@NotBlank @Size(max=100) String name,
        @NotNull @DecimalMin("0.01") @Digits(integer=10, fraction=2) BigDecimal targetAmount) {}
    public record Contribution(@NotNull @DecimalMin("0.01") @Digits(integer=10, fraction=2) BigDecimal amount) {}
    public record Goal(long id, String name, String targetAmount, String savedAmount) {}
}
