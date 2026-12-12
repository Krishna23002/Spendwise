package com.example.spendwise;

import static com.example.spendwise.Models.*;
import static org.springframework.http.HttpStatus.*;
import java.nio.charset.StandardCharsets;
import java.security.Principal;
import java.util.Locale;
import jakarta.validation.Valid;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/auth")
class Accounts {
    private final JdbcClient db;
    private final PasswordEncoder encoder;

    Accounts(JdbcClient db, PasswordEncoder encoder) {
        this.db = db;
        this.encoder = encoder;
    }

    @GetMapping("/csrf") CsrfToken csrf(CsrfToken csrf) { return csrf; }
    @GetMapping("/me") Account me(Principal principal) { return account(principal); }

    Account account(Principal principal) {
        if (principal == null) throw new ResponseStatusException(UNAUTHORIZED, "Log in first.");
        return db.sql("select id, name, email from users where email = :email")
            .param("email", principal.getName())
            .query(Account.class).optional()
            .orElseThrow(() -> new ResponseStatusException(UNAUTHORIZED, "Log in again."));
    }

    @PostMapping("/register") @ResponseStatus(CREATED) @Transactional
    Account register(@Valid @RequestBody Signup input) {
        if (input.password().getBytes(StandardCharsets.UTF_8).length > 72 || input.password().isBlank()) {
            throw new ResponseStatusException(BAD_REQUEST, "Use a non-blank password of 8 to 72 UTF-8 bytes.");
        }
        try {
            Account account = db.sql("""
                insert into users (name, email, password_hash) values (:name, :email, :password)
                returning id, name, email
                """).param("name", input.name().strip())
                .param("email", input.email().strip().toLowerCase(Locale.ROOT))
                .param("password", encoder.encode(input.password())).query(Account.class).single();
            for (String name : new String[]{"Food", "Travel", "Education", "Shopping", "Bills", "Other"}) {
                addCategory(account.id(), name, Type.EXPENSE);
            }
            for (String name : new String[]{"Salary", "Freelance", "Other"}) {
                addCategory(account.id(), name, Type.INCOME);
            }
            return account;
        } catch (DuplicateKeyException ex) {
            throw new ResponseStatusException(CONFLICT, "An account already exists for this email.");
        }
    }

    void addCategory(long user, String name, Type type) {
        db.sql("insert into categories (user_id, category_name, type) values (:u, :name, :type)")
            .param("u", user).param("name", name).param("type", type.name()).update();
    }
}
