package com.example.spendwise;

import static com.example.spendwise.Models.*;
import static org.springframework.http.HttpStatus.*;
import java.math.BigDecimal;
import java.security.Principal;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.*;
import java.time.format.DateTimeParseException;
import java.util.List;
import jakarta.validation.Valid;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api")
class FinanceApi {
    private final JdbcClient db;
    private final Accounts accounts;

    FinanceApi(JdbcClient db, Accounts accounts) {
        this.db = db;
        this.accounts = accounts;
    }

    private long owner(Principal principal) { return accounts.account(principal).id(); }

    private static String money(BigDecimal value) {
        return value.setScale(2).toPlainString();
    }

    private static YearMonth monthOf(String value) {
        if (value == null || value.isBlank()) return YearMonth.now();
        try {
            if (!value.matches("[0-9]{4}-[0-9]{2}")) throw new DateTimeParseException("Bad format", value, 0);
            var month = YearMonth.parse(value);
            if (month.getYear() < 1900) throw new DateTimeParseException("Bad year", value, 0);
            return month;
        } catch (DateTimeParseException ex) {
            throw new ResponseStatusException(BAD_REQUEST, "Choose a valid month (YYYY-MM).");
        }
    }

    private static void checkDate(LocalDate date) {
        if (date.getYear() < 1900 || date.getYear() > 9999) {
            throw new ResponseStatusException(BAD_REQUEST, "Use a date between 1900 and 9999.");
        }
    }

    private void ownedCategory(long user, long category, Type type) {
        if (db.sql("select id from categories where user_id=:u and id=:id and type=:t")
            .param("u", user).param("id", category).param("t", type.name())
            .query(Long.class).optional().isEmpty()) {
            throw new ResponseStatusException(BAD_REQUEST, "Choose one of your categories for this transaction type.");
        }
    }

    @GetMapping("/categories")
    List<Category> categories(Principal principal) {
        return db.sql("""
            select id, category_name as name, type from categories
            where user_id=:u order by type, category_name
            """).param("u", owner(principal)).query(Category.class).list();
    }

    @PostMapping("/categories") @ResponseStatus(CREATED)
    Category addCategory(Principal principal, @Valid @RequestBody CategoryInput input) {
        return db.sql("""
            insert into categories (user_id, category_name, type) values (:u,:name,:type)
            returning id, category_name as name, type
            """).param("u", owner(principal)).param("name", input.name().strip())
            .param("type", input.type().name()).query(Category.class).single();
    }

    @PutMapping("/categories/{id}")
    Category renameCategory(Principal principal, @PathVariable long id, @Valid @RequestBody CategoryInput input) {
        return db.sql("""
            update categories set category_name=:name where user_id=:u and id=:id and type=:type
            returning id, category_name as name, type
            """).param("u", owner(principal)).param("id", id).param("name", input.name().strip())
            .param("type", input.type().name()).query(Category.class).optional()
            .orElseThrow(() -> missing("Category"));
    }

    @DeleteMapping("/categories/{id}") @ResponseStatus(NO_CONTENT)
    void deleteCategory(Principal principal, @PathVariable long id) {
        if (db.sql("delete from categories where user_id=:u and id=:id").param("u", owner(principal))
            .param("id", id).update() == 0) throw missing("Category");
    }

    private static ResponseStatusException missing(String kind) {
        return new ResponseStatusException(NOT_FOUND, kind + " not found.");
    }

    private static Entry entry(ResultSet rs, int row) throws SQLException {
        return new Entry(rs.getLong("id"), rs.getString("type"), rs.getLong("category_id"),
            rs.getString("category_name"), money(rs.getBigDecimal("amount")),
            rs.getObject("transaction_date", LocalDate.class), rs.getString("description"));
    }

    private static final String SELECT_ENTRIES = """
        select t.*, c.category_name from transactions t
        join categories c on c.id=t.category_id and c.user_id=t.user_id
        where t.user_id=:u
        """;

    @GetMapping("/transactions")
    List<Entry> history(Principal principal, @RequestParam(required=false) String month) {
        long user = owner(principal);
        String order = " order by t.transaction_date desc, t.id desc";
        if (month == null || month.isBlank()) {
            return db.sql(SELECT_ENTRIES + order).param("u", user).query(FinanceApi::entry).list();
        }
        YearMonth period = monthOf(month);
        return db.sql(SELECT_ENTRIES + " and t.transaction_date>=:start and t.transaction_date<:end" + order)
            .param("u", user).param("start", period.atDay(1)).param("end", period.plusMonths(1).atDay(1))
            .query(FinanceApi::entry).list();
    }

    @PostMapping("/transactions") @ResponseStatus(CREATED)
    Entry addEntry(Principal principal, @Valid @RequestBody TransactionInput input) {
        return writeEntry(owner(principal), null, input);
    }

    @PutMapping("/transactions/{id}")
    Entry changeEntry(Principal principal, @PathVariable long id, @Valid @RequestBody TransactionInput input) {
        return writeEntry(owner(principal), id, input);
    }

    private Entry writeEntry(long user, Long id, TransactionInput input) {
        checkDate(input.date());
        ownedCategory(user, input.categoryId(), input.type());
        String change = id == null ? """
            insert into transactions (user_id,category_id,amount,type,transaction_date,description)
            values (:u,:category,:amount,:type,:date,:note) returning *
            """ : """
            update transactions set category_id=:category,amount=:amount,type=:type,
                transaction_date=:date,description=:note where user_id=:u and id=:id returning *
            """;
        var query = db.sql("with changed as (" + change + """
            ) select t.*, c.category_name from changed t
            join categories c on c.id=t.category_id and c.user_id=t.user_id
            """).param("u", user).param("category", input.categoryId()).param("amount", input.amount())
            .param("type", input.type().name()).param("date", input.date())
            .param("note", input.description() == null ? "" : input.description().strip());
        if (id != null) query = query.param("id", id);
        return query.query(FinanceApi::entry).optional().orElseThrow(() -> missing("Transaction"));
    }

    @DeleteMapping("/transactions/{id}") @ResponseStatus(NO_CONTENT)
    void deleteEntry(Principal principal, @PathVariable long id) {
        if (db.sql("delete from transactions where user_id=:u and id=:id")
            .param("u", owner(principal)).param("id", id).update() == 0) throw missing("Transaction");
    }

    @GetMapping("/reports/monthly")
    Monthly monthly(Principal principal, @RequestParam(required=false) String month) {
        var period = monthOf(month);
        return db.sql("""
            select coalesce(sum(amount) filter (where type='INCOME'),0) as income,
                   coalesce(sum(amount) filter (where type='EXPENSE'),0) as expenses,
                   count(*) as entries from transactions
            where user_id=:u and transaction_date>=:start and transaction_date<:end
            """).param("u", owner(principal)).param("start", period.atDay(1))
            .param("end", period.plusMonths(1).atDay(1)).query((rs,i) -> {
                BigDecimal income = rs.getBigDecimal("income"), expenses = rs.getBigDecimal("expenses");
                return new Monthly(period.toString(), money(income), money(expenses),
                    money(income.subtract(expenses)), rs.getLong("entries"));
            }).single();
    }

    @GetMapping("/reports/category-wise")
    List<Breakdown> reportCategories(Principal principal, @RequestParam(required=false) String month,
        @RequestParam(defaultValue="EXPENSE") Type type) {
        var period = monthOf(month);
        return db.sql("""
            select c.id, c.category_name, sum(t.amount) as total from transactions t
            join categories c on c.id=t.category_id and c.user_id=t.user_id
            where t.user_id=:u and t.type=:type and t.transaction_date>=:start and t.transaction_date<:end
            group by c.id,c.category_name order by total desc,c.category_name
            """).param("u", owner(principal)).param("type", type.name()).param("start", period.atDay(1))
            .param("end", period.plusMonths(1).atDay(1)).query((rs,i) ->
                new Breakdown(rs.getLong("id"), rs.getString("category_name"), money(rs.getBigDecimal("total"))))
            .list();
    }

    @GetMapping("/budgets")
    List<Budget> budgets(Principal principal, @RequestParam(required=false) String month) {
        return readBudgets(owner(principal), monthOf(month));
    }

    private List<Budget> readBudgets(long user, YearMonth month) {
        return db.sql("""
            select b.id, b.category_id, c.category_name, b.monthly_limit, coalesce(sum(t.amount),0) as spent
            from budgets b join categories c on c.id=b.category_id and c.user_id=b.user_id
            left join transactions t on t.user_id=b.user_id and t.category_id=b.category_id
              and t.type='EXPENSE' and t.transaction_date>=:start and t.transaction_date<:end
            where b.user_id=:u and b.month=:start
            group by b.id,c.category_name order by c.category_name
            """).param("u", user).param("start", month.atDay(1))
            .param("end", month.plusMonths(1).atDay(1)).query((rs,i) -> {
                BigDecimal limit = rs.getBigDecimal("monthly_limit"), spent = rs.getBigDecimal("spent");
                int compared = spent.compareTo(limit);
                String status = compared > 0 ? "OVER" : compared == 0 ? "AT_LIMIT" :
                    spent.compareTo(limit.multiply(new BigDecimal("0.80"))) >= 0 ? "NEAR" : "OK";
                return new Budget(rs.getLong("id"), rs.getLong("category_id"), rs.getString("category_name"),
                    month.toString(), money(limit), money(spent), money(limit.subtract(spent)), status);
            }).list();
    }

    @PostMapping("/budgets")
    Budget saveBudget(Principal principal, @Valid @RequestBody BudgetInput input) {
        var month = monthOf(input.month());
        long user = owner(principal);
        ownedCategory(user, input.categoryId(), Type.EXPENSE);
        db.sql("""
            insert into budgets (user_id,category_id,monthly_limit,month) values (:u,:category,:amount,:month)
            on conflict (user_id,category_id,month) do update set monthly_limit=excluded.monthly_limit
            """).param("u", user).param("category", input.categoryId()).param("amount", input.monthlyLimit())
            .param("month", month.atDay(1)).update();
        return readBudgets(user, month).stream().filter(b -> b.categoryId() == input.categoryId())
            .findFirst().orElseThrow(() -> missing("Budget"));
    }

    @DeleteMapping("/budgets/{id}") @ResponseStatus(NO_CONTENT)
    void deleteBudget(Principal principal, @PathVariable long id) {
        if (db.sql("delete from budgets where user_id=:u and id=:id").param("u", owner(principal))
            .param("id", id).update() == 0) throw missing("Budget");
    }

    private static Goal goal(ResultSet rs, int row) throws SQLException {
        return new Goal(rs.getLong("id"), rs.getString("name"), money(rs.getBigDecimal("target_amount")),
            money(rs.getBigDecimal("saved_amount")));
    }

    @GetMapping("/goals")
    List<Goal> goals(Principal principal) {
        return db.sql("select * from savings_goals where user_id=:u order by id desc")
            .param("u", owner(principal)).query(FinanceApi::goal).list();
    }

    @PostMapping("/goals") @ResponseStatus(CREATED)
    Goal createGoal(Principal principal, @Valid @RequestBody GoalInput input) {
        return db.sql("insert into savings_goals (user_id,name,target_amount) values (:u,:name,:amount) returning *")
            .param("u", owner(principal)).param("name", input.name().strip()).param("amount", input.targetAmount())
            .query(FinanceApi::goal).single();
    }

    @PostMapping("/goals/{id}/contributions")
    Goal contribute(Principal principal, @PathVariable long id, @Valid @RequestBody Contribution input) {
        long user = owner(principal);
        var changed = db.sql("""
            update savings_goals set saved_amount=saved_amount+:amount
            where user_id=:u and id=:id and saved_amount+:amount<=target_amount returning *
            """).param("u", user).param("id", id).param("amount", input.amount()).query(FinanceApi::goal).optional();
        if (changed.isPresent()) return changed.get();
        if (db.sql("select id from savings_goals where user_id=:u and id=:id").param("u", user)
            .param("id", id).query(Long.class).optional().isEmpty()) throw missing("Goal");
        throw new ResponseStatusException(BAD_REQUEST, "That contribution exceeds the remaining target.");
    }

    @DeleteMapping("/goals/{id}") @ResponseStatus(NO_CONTENT)
    void deleteGoal(Principal principal, @PathVariable long id) {
        if (db.sql("delete from savings_goals where user_id=:u and id=:id").param("u", owner(principal))
            .param("id", id).update() == 0) throw missing("Goal");
    }
}
