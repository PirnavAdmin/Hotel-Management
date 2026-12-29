using HMS.Models;
using Microsoft.EntityFrameworkCore;
using System.Data.Common;

namespace HMS.Data;

public static class DbInitializer
{
    public static void Initialize(AppDbContext context)
    {
        EnsureTablesSchema(context);
        EnsureStoredProcedures(context);

        // ============================================================
        // FIND OR CREATE ADMIN ROLE
        // ============================================================

        var adminRole = context.Roles
            .FirstOrDefault(r =>
                r.RoleName == "Admin" &&
                r.DeletedAt == null);

        if (adminRole == null)
        {
            adminRole = new Role
            {
                RoleName = "Admin",
                Description = "Full system administration access",
                IsActive = true,
                CreatedAt = DateTime.UtcNow,
                UpdatedAt = DateTime.UtcNow
            };
            context.Roles.Add(adminRole);
            context.SaveChanges();
        }

        var posRole = context.Roles.FirstOrDefault(r => r.RoleName == "User POS" && r.DeletedAt == null);
        if (posRole == null)
        {
            posRole = new Role
            {
                RoleName = "User POS",
                Description = "Billing and floor orders access",
                IsActive = true,
                CreatedAt = DateTime.UtcNow,
                UpdatedAt = DateTime.UtcNow
            };
            context.Roles.Add(posRole);
            context.SaveChanges();
        }

        var kotRole = context.Roles.FirstOrDefault(r => r.RoleName == "Kitchen KOT" && r.DeletedAt == null);
        if (kotRole == null)
        {
            kotRole = new Role
            {
                RoleName = "Kitchen KOT",
                Description = "Kitchen display system access",
                IsActive = true,
                CreatedAt = DateTime.UtcNow,
                UpdatedAt = DateTime.UtcNow
            };
            context.Roles.Add(kotRole);
            context.SaveChanges();
        }

        var superAdminRole = context.Roles.FirstOrDefault(r => r.RoleName == "PlatformSuperAdmin" && r.DeletedAt == null);
        if (superAdminRole == null)
        {
            superAdminRole = new Role
            {
                RoleName = "PlatformSuperAdmin",
                Description = "PIRNAV SaaS platform super administrator",
                IsActive = true,
                CreatedAt = DateTime.UtcNow,
                UpdatedAt = DateTime.UtcNow
            };
            context.Roles.Add(superAdminRole);
            context.SaveChanges();
        }

        var ownerRole = context.Roles.FirstOrDefault(r => r.RoleName == "RestaurantOwner" && r.DeletedAt == null);
        if (ownerRole == null)
        {
            ownerRole = new Role
            {
                RoleName = "RestaurantOwner",
                Description = "Primary owner of a registered restaurant organization",
                IsActive = true,
                CreatedAt = DateTime.UtcNow,
                UpdatedAt = DateTime.UtcNow
            };
            context.Roles.Add(ownerRole);
            context.SaveChanges();
        }

        EnsureSaasSeeds(context, superAdminRole, adminRole, posRole, kotRole);

        // ============================================================
        // SEED/ENSURE PIRNAV & ADMIN USERS
        // ============================================================

        var pirnavUser = context.Users.FirstOrDefault(u => u.UserName == "pirnav" && u.DeletedAt == null);
        const string pirnavUsername = "pirnav";
        const string pirnavPassword = "Admin@123";
        const string pirnavEmail = "pasupuleti.bhanu7@gmail.com";

        if (pirnavUser == null)
        {
            pirnavUser = new User
            {
                RoleId = superAdminRole.RoleId,
                BranchId = null,
                FullName = "pirnav",
                UserName = pirnavUsername,
                Password = pirnavPassword,
                ConfirmPassword = pirnavPassword,
                PasswordHash = BCrypt.Net.BCrypt.HashPassword(pirnavPassword),
                Email = pirnavEmail,
                Phone = "9999999999",
                PinCode = "1234",
                IsActive = true,
                CreatedAt = DateTime.UtcNow,
                UpdatedAt = DateTime.UtcNow
            };
            context.Users.Add(pirnavUser);
            context.SaveChanges();
        }
        else
        {
            pirnavUser.RoleId = superAdminRole.RoleId;
            pirnavUser.FullName = "pirnav";
            pirnavUser.Email = pirnavEmail;
            pirnavUser.Password = pirnavPassword;
            pirnavUser.ConfirmPassword = pirnavPassword;
            pirnavUser.PasswordHash = BCrypt.Net.BCrypt.HashPassword(pirnavPassword);
            pirnavUser.IsActive = true;
            context.SaveChanges();
        }

        var oldVikasUsers = context.Users.Where(u => u.Email == "maturi.vikas@pirnav.com" || u.UserName == "pirnav").ToList();
        foreach (var u in oldVikasUsers)
        {
            u.Email = pirnavEmail;
        }
        if (oldVikasUsers.Count > 0)
        {
            context.SaveChanges();
        }

        var adminUser = context.Users.FirstOrDefault(u => u.UserName == "admin" && u.DeletedAt == null);
        const string adminUsername = "admin";
        const string adminPassword = "Admin@123";
        const string adminEmail = "admin@bhanupos.com";

        if (adminUser == null)
        {
            adminUser = new User
            {
                RoleId = adminRole.RoleId,
                BranchId = null,
                FullName = "pirnav",
                UserName = adminUsername,
                Password = adminPassword,
                ConfirmPassword = adminPassword,
                PasswordHash = BCrypt.Net.BCrypt.HashPassword(adminPassword),
                Email = adminEmail,
                Phone = "9999999999",
                PinCode = "1234",
                IsActive = true,
                CreatedAt = DateTime.UtcNow,
                UpdatedAt = DateTime.UtcNow
            };
            context.Users.Add(adminUser);
            context.SaveChanges();
        }
        else
        {
            adminUser.RoleId = adminRole.RoleId;
            adminUser.FullName = "pirnav";
            adminUser.UserName = adminUsername;
            adminUser.Password = adminPassword;
            adminUser.ConfirmPassword = adminPassword;
            adminUser.PasswordHash = BCrypt.Net.BCrypt.HashPassword(adminPassword);
            adminUser.Email = adminEmail;
            adminUser.BranchId = null;
            adminUser.IsActive = true;
            context.SaveChanges();
        }

        // Also seed/update "admins" username alias so both admin and admins logins work
        var adminsUser = context.Users.FirstOrDefault(u => u.UserName == "admins" && u.DeletedAt == null);
        if (adminsUser == null)
        {
            adminsUser = new User
            {
                RoleId = adminRole.RoleId,
                BranchId = null,
                FullName = "pirnav",
                UserName = "admins",
                Password = adminPassword,
                ConfirmPassword = adminPassword,
                PasswordHash = BCrypt.Net.BCrypt.HashPassword(adminPassword),
                Email = "admins@bhanupos.com",
                Phone = "9999999999",
                PinCode = "1234",
                IsActive = true,
                CreatedAt = DateTime.UtcNow,
                UpdatedAt = DateTime.UtcNow
            };
            context.Users.Add(adminsUser);
            context.SaveChanges();
        }
        else
        {
            adminsUser.RoleId = adminRole.RoleId;
            adminsUser.FullName = "pirnav";
            adminsUser.UserName = "admins";
            adminsUser.Password = adminPassword;
            adminsUser.ConfirmPassword = adminPassword;
            adminsUser.PasswordHash = BCrypt.Net.BCrypt.HashPassword(adminPassword);
            adminsUser.Email = "admins@bhanupos.com";
            adminsUser.BranchId = null;
            adminsUser.IsActive = true;
            context.SaveChanges();
        }

        // Seed/ensure dedicated PlatformSuperAdmin account
        var superAdminUser = context.Users.FirstOrDefault(u => u.UserName == "superadmin" && u.DeletedAt == null);
        const string superAdminUsername = "superadmin";
        const string superAdminPassword = "SuperAdmin@123";
        const string superAdminEmail = "superadmin@pirnav.com";

        if (superAdminUser == null)
        {
            superAdminUser = new User
            {
                RoleId = superAdminRole.RoleId,
                BranchId = null,
                FullName = "Platform Super Admin",
                UserName = superAdminUsername,
                Password = superAdminPassword,
                ConfirmPassword = superAdminPassword,
                PasswordHash = BCrypt.Net.BCrypt.HashPassword(superAdminPassword),
                Email = superAdminEmail,
                Phone = "9999999998",
                PinCode = "9999",
                IsActive = true,
                CreatedAt = DateTime.UtcNow,
                UpdatedAt = DateTime.UtcNow
            };
            context.Users.Add(superAdminUser);
            context.SaveChanges();
        }
        else
        {
            superAdminUser.RoleId = superAdminRole.RoleId;
            superAdminUser.FullName = "Platform Super Admin";
            superAdminUser.UserName = superAdminUsername;
            superAdminUser.Password = superAdminPassword;
            superAdminUser.ConfirmPassword = superAdminPassword;
            superAdminUser.PasswordHash = BCrypt.Net.BCrypt.HashPassword(superAdminPassword);
            superAdminUser.Email = superAdminEmail;
            superAdminUser.BranchId = null;
            superAdminUser.IsActive = true;
            context.SaveChanges();
        }

        // Seed staff_persons, ingredients, salary_payments, and inventory_purchases
        try
        {
            if (!context.StaffPersons.Any())
            {
                var initialStaff = new List<StaffPerson>
                {
                    new StaffPerson { FullName = "Suresh Reddy", RoleTitle = "General Manager", Department = "Management", BaseSalary = 50000m, Phone = "9876543210", Shift = "General", IsActive = true, CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow },
                    new StaffPerson { FullName = "Vikas Anand", RoleTitle = "Head Bartender", Department = "Bar", BaseSalary = 30000m, Phone = "9876543211", Shift = "Evening", IsActive = true, CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow },
                    new StaffPerson { FullName = "Rahul Sharma", RoleTitle = "Senior Mixologist", Department = "Bar", BaseSalary = 28000m, Phone = "9876543212", Shift = "Evening", IsActive = true, CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow },
                    new StaffPerson { FullName = "Chef Sanjeev Kumar", RoleTitle = "Executive Chef", Department = "Kitchen", BaseSalary = 45000m, Phone = "9876543213", Shift = "Morning", IsActive = true, CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow },
                    new StaffPerson { FullName = "Anil Verma", RoleTitle = "Sous Chef", Department = "Kitchen", BaseSalary = 32000m, Phone = "9876543214", Shift = "Morning", IsActive = true, CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow },
                    new StaffPerson { FullName = "Pooja Patel", RoleTitle = "Cashier & Accountant", Department = "Management", BaseSalary = 26000m, Phone = "9876543215", Shift = "General", IsActive = true, CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow },
                    new StaffPerson { FullName = "Kiran Rao", RoleTitle = "Head Captain", Department = "Dining / Service", BaseSalary = 24000m, Phone = "9876543216", Shift = "Evening", IsActive = true, CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow },
                    new StaffPerson { FullName = "Ramesh Babu", RoleTitle = "Senior Steward", Department = "Dining / Service", BaseSalary = 20000m, Phone = "9876543217", Shift = "Evening", IsActive = true, CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow }
                };
                context.StaffPersons.AddRange(initialStaff);
                context.SaveChanges();
            }

            if (!context.Ingredients.Any())
            {
                var initialIngredients = new List<Ingredient>
                {
                    new Ingredient { Name = "Johnnie Walker Black Label", IngredientName = "Johnnie Walker Black Label", Category = "Whiskey", Unit = "Bottle", CurrentStock = 24m, MinimumThreshold = 5m, UnitCost = 2800m, CostPerUnit = 2800m, ReorderLevel = 5m, Mrp = 3800m, Supplier = "Diageo Direct", IsActive = true, CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow },
                    new Ingredient { Name = "Absolut Vodka", IngredientName = "Absolut Vodka", Category = "Vodka & Gin", Unit = "Bottle", CurrentStock = 18m, MinimumThreshold = 4m, UnitCost = 1900m, CostPerUnit = 1900m, ReorderLevel = 4m, Mrp = 2600m, Supplier = "Pernod Ricard", IsActive = true, CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow },
                    new Ingredient { Name = "Corona Extra Beer", IngredientName = "Corona Extra Beer", Category = "Beer", Unit = "Bottle", CurrentStock = 120m, MinimumThreshold = 24m, UnitCost = 180m, CostPerUnit = 180m, ReorderLevel = 24m, Mrp = 300m, Supplier = "Anheuser-Busch", IsActive = true, CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow },
                    new Ingredient { Name = "Sula Cabernet Shiraz", IngredientName = "Sula Cabernet Shiraz", Category = "Wine", Unit = "Bottle", CurrentStock = 30m, MinimumThreshold = 6m, UnitCost = 950m, CostPerUnit = 950m, ReorderLevel = 6m, Mrp = 1500m, Supplier = "Sula Vineyards", IsActive = true, CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow },
                    new Ingredient { Name = "Basmati Rice Premium", IngredientName = "Basmati Rice Premium", Category = "Grains & Rice", Unit = "KG", CurrentStock = 200m, MinimumThreshold = 30m, UnitCost = 95m, CostPerUnit = 95m, ReorderLevel = 30m, Mrp = 120m, Supplier = "Royal Grains Ltd", IsActive = true, CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow },
                    new Ingredient { Name = "Fresh Paneer", IngredientName = "Fresh Paneer", Category = "Dairy & Cheeses", Unit = "KG", CurrentStock = 3m, MinimumThreshold = 10m, UnitCost = 320m, CostPerUnit = 320m, ReorderLevel = 10m, Mrp = 400m, Supplier = "Dairy Fresh Co", IsActive = true, CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow },
                    new Ingredient { Name = "Fresh Mint Leaves", IngredientName = "Fresh Mint Leaves", Category = "Garnishes", Unit = "GM", CurrentStock = 0m, MinimumThreshold = 500m, UnitCost = 0.20m, CostPerUnit = 0.20m, ReorderLevel = 500m, Mrp = 0.50m, Supplier = "Local Green Market", IsActive = true, CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow }
                };
                context.Ingredients.AddRange(initialIngredients);
                context.SaveChanges();
            }

            var staffList = context.StaffPersons.ToList();
            bool staffChanged = false;
            foreach (var st in staffList)
            {
                var roleLower = (st.RoleTitle ?? "").ToLowerInvariant();
                string targetDept = "Dining / Service";
                decimal targetSalary = 22000m;

                if (roleLower.Contains("bartender") || roleLower.Contains("bar") || roleLower.Contains("mixologist") || roleLower.Contains("sommelier"))
                {
                    targetDept = "Bar";
                    targetSalary = 28000m;
                }
                else if (roleLower.Contains("chef") || roleLower.Contains("cook") || roleLower.Contains("kitchen") || roleLower.Contains("commis"))
                {
                    targetDept = "Kitchen";
                    targetSalary = 32000m;
                }
                else if (roleLower.Contains("manager") || roleLower.Contains("supervisor") || roleLower.Contains("cashier") || roleLower.Contains("accountant") || roleLower.Contains("admin"))
                {
                    targetDept = "Management";
                    targetSalary = 45000m;
                }

                if (string.IsNullOrWhiteSpace(st.Department) || (st.Department == "Dining / Service" && targetDept != "Dining / Service"))
                {
                    st.Department = targetDept;
                    staffChanged = true;
                }
                if (st.BaseSalary <= 0 || (st.BaseSalary == 25000.00m && targetSalary != 25000.00m))
                {
                    st.BaseSalary = targetSalary;
                    staffChanged = true;
                }
            }
            if (staffChanged)
            {
                context.SaveChanges();
            }

            // Seed initial salary payments if empty
            if (!context.SalaryPayments.Any() && staffList.Any())
            {
                var currentMonthStr = DateTime.UtcNow.ToString("yyyy-MM");
                var paymentList = new List<SalaryPayment>();
                foreach (var st in staffList.Take(6))
                {
                    paymentList.Add(new SalaryPayment
                    {
                        StaffId = st.StaffId,
                        StaffName = st.FullName,
                        RoleTitle = st.RoleTitle,
                        Department = st.Department ?? "Dining / Service",
                        Amount = st.BaseSalary,
                        PaymentDate = DateTime.UtcNow.AddDays(-2),
                        PaymentMonth = currentMonthStr,
                        PaymentMethod = "BANK_TRANSFER",
                        TransactionReference = $"TXN-{DateTime.UtcNow:yyyyMM}-{st.StaffId:D4}",
                        Remarks = $"Monthly salary for {currentMonthStr}",
                        Status = "COMPLETED",
                        CreatedAt = DateTime.UtcNow,
                        UpdatedAt = DateTime.UtcNow
                    });
                }
                context.SalaryPayments.AddRange(paymentList);
                context.SaveChanges();
            }

            // Seed initial inventory purchases if empty
            if (!context.InventoryPurchases.Any())
            {
                var items = context.Ingredients.Where(i => i.IsActive).Take(6).ToList();
                var purchaseList = new List<InventoryPurchase>();
                foreach (var itm in items)
                {
                    var isBar = (itm.Category ?? "").ToLower().Contains("bar") || (itm.Category ?? "").ToLower().Contains("drink") || (itm.Category ?? "").ToLower().Contains("liquor") || (itm.Category ?? "").ToLower().Contains("beer") || (itm.Category ?? "").ToLower().Contains("wine") || (itm.Category ?? "").ToLower().Contains("whiskey");
                    var qty = itm.CurrentStock > 0 ? itm.CurrentStock : 10m;
                    var cost = itm.UnitCost > 0 ? itm.UnitCost : 150m;
                    purchaseList.Add(new InventoryPurchase
                    {
                        IngredientId = itm.IngredientId,
                        ItemName = itm.Name ?? itm.IngredientName ?? "Stock Item",
                        Department = isBar ? "Bar" : "Dine",
                        Supplier = !string.IsNullOrWhiteSpace(itm.Supplier) ? itm.Supplier : "AVSR Direct Supply",
                        Quantity = qty,
                        UnitCost = cost,
                        TotalAmount = qty * cost,
                        Note = "Initial stock procurement",
                        PurchaseDate = DateTime.UtcNow.AddDays(-5),
                        CreatedAt = DateTime.UtcNow
                    });
                }
                if (purchaseList.Any())
                {
                    context.InventoryPurchases.AddRange(purchaseList);
                    context.SaveChanges();
                }
            }
        }
        catch { }

        SeedAccountingData(context);
        SeedMenuItems(context);
    }



    
    private static void SeedMenuItems(AppDbContext context)
    {
        try
        {
            var count = context.MenuItems.Count(m => m.DeletedAt == null);
            if (count > 5) return;

            var conn = context.Database.GetDbConnection();
            if (conn.State != System.Data.ConnectionState.Open)
            {
                conn.Open();
            }

            var sqlPath = Path.Combine(AppContext.BaseDirectory, "Data", "seed_menu_items.sql");
            if (!File.Exists(sqlPath))
            {
                sqlPath = Path.Combine(Directory.GetCurrentDirectory(), "Data", "seed_menu_items.sql");
            }

            if (File.Exists(sqlPath))
            {
                var sql = File.ReadAllText(sqlPath);
                SafeExecuteSql(conn, sql);
            }
        }
        catch { }
    }

    private static void SeedAccountingData(AppDbContext context)
    {
        try
        {
            var existingCodes = context.ChartOfAccounts
                .AsNoTracking()
                .Select(a => a.Code)
                .ToHashSet(StringComparer.OrdinalIgnoreCase);

            var now = DateTime.UtcNow;
            var standardAccounts = new List<ChartOfAccount>
            {
                // ASSETS (Debit Normal Balance)
                new() { Code = "1001", AccountName = "Cash in Hand", AccountGroup = "Assets", AccountType = "Current Asset", NormalBalance = "Debit", Description = "Physical cash in restaurant register", IsSystemAccount = true, IsActive = true, CreatedAt = now, UpdatedAt = now },
                new() { Code = "1002", AccountName = "Bank & UPI Collections", AccountGroup = "Assets", AccountType = "Current Asset", NormalBalance = "Debit", Description = "HDFC / ICICI POS terminal & UPI settled account", IsSystemAccount = true, IsActive = true, CreatedAt = now, UpdatedAt = now },
                new() { Code = "1100", AccountName = "Accounts Receivable", AccountGroup = "Assets", AccountType = "Current Asset", NormalBalance = "Debit", Description = "Credit customer receivables & pending card settlements", IsSystemAccount = true, IsActive = true, CreatedAt = now, UpdatedAt = now },
                new() { Code = "1200", AccountName = "Kitchen & Bar Inventory Asset", AccountGroup = "Assets", AccountType = "Current Asset", NormalBalance = "Debit", Description = "Food ingredients, liquor & beverage stock on hand", IsSystemAccount = true, IsActive = true, CreatedAt = now, UpdatedAt = now },
                new() { Code = "1500", AccountName = "Kitchen & Bar Equipment", AccountGroup = "Assets", AccountType = "Fixed Asset", NormalBalance = "Debit", Description = "Ovens, chillers, espresso machines, POS hardware & furniture", IsSystemAccount = false, IsActive = true, CreatedAt = now, UpdatedAt = now },

                // LIABILITIES (Credit Normal Balance)
                new() { Code = "2001", AccountName = "Accounts Payable (Suppliers)", AccountGroup = "Liabilities", AccountType = "Current Liability", NormalBalance = "Credit", Description = "Unpaid vendor bills for kitchen & bar stock procurement", IsSystemAccount = true, IsActive = true, CreatedAt = now, UpdatedAt = now },
                new() { Code = "2100", AccountName = "GST & Output Tax Payable", AccountGroup = "Liabilities", AccountType = "Current Liability", NormalBalance = "Credit", Description = "Collected GST / VAT / Service Tax awaiting remittance", IsSystemAccount = true, IsActive = true, CreatedAt = now, UpdatedAt = now },
                new() { Code = "2200", AccountName = "Salaries & Wages Payable", AccountGroup = "Liabilities", AccountType = "Current Liability", NormalBalance = "Credit", Description = "Accrued staff payroll obligations", IsSystemAccount = false, IsActive = true, CreatedAt = now, UpdatedAt = now },

                // EQUITY (Credit Normal Balance)
                new() { Code = "3001", AccountName = "Owner Capital & Equity", AccountGroup = "Equity", AccountType = "Equity", NormalBalance = "Credit", Description = "Partners initial capital infusion & ownership equity", IsSystemAccount = true, IsActive = true, CreatedAt = now, UpdatedAt = now },
                new() { Code = "3100", AccountName = "Retained Earnings", AccountGroup = "Equity", AccountType = "Equity", NormalBalance = "Credit", Description = "Accumulated net profits retained in business", IsSystemAccount = true, IsActive = true, CreatedAt = now, UpdatedAt = now },

                // INCOME (Credit Normal Balance)
                new() { Code = "4001", AccountName = "Food & Dine-In Sales Revenue", AccountGroup = "Income", AccountType = "Operating Revenue", NormalBalance = "Credit", Description = "Dine-in, takeaway and delivery food sales net of GST", IsSystemAccount = true, IsActive = true, CreatedAt = now, UpdatedAt = now },
                new() { Code = "4002", AccountName = "Bar & Beverage Sales Revenue", AccountGroup = "Income", AccountType = "Operating Revenue", NormalBalance = "Credit", Description = "Cocktails, liquor, beer, wine and bar counter sales", IsSystemAccount = true, IsActive = true, CreatedAt = now, UpdatedAt = now },
                new() { Code = "4003", AccountName = "Service Charge & Other Income", AccountGroup = "Income", AccountType = "Operating Revenue", NormalBalance = "Credit", Description = "Service charges, corkage & miscellaneous revenue", IsSystemAccount = true, IsActive = true, CreatedAt = now, UpdatedAt = now },

                // EXPENSES (Debit Normal Balance)
                new() { Code = "5001", AccountName = "Inventory & COGS Purchases", AccountGroup = "Expenses", AccountType = "Cost of Goods Sold", NormalBalance = "Debit", Description = "Raw ingredients, liquor restocking & direct kitchen/bar purchases", IsSystemAccount = true, IsActive = true, CreatedAt = now, UpdatedAt = now },
                new() { Code = "5002", AccountName = "Staff Salaries & Payroll", AccountGroup = "Expenses", AccountType = "Operating Expense", NormalBalance = "Debit", Description = "Monthly wages, incentives and chef/waiter payroll", IsSystemAccount = true, IsActive = true, CreatedAt = now, UpdatedAt = now },
                new() { Code = "5003", AccountName = "Utilities, Rent & Petty Expenses", AccountGroup = "Expenses", AccountType = "Operating Expense", NormalBalance = "Debit", Description = "Electricity, gas, rent, cleaning & petty cash overheads", IsSystemAccount = false, IsActive = true, CreatedAt = now, UpdatedAt = now },
                new() { Code = "5004", AccountName = "Depreciation Expense", AccountGroup = "Expenses", AccountType = "Non-Cash Expense", NormalBalance = "Debit", Description = "Periodic depreciation of kitchen, bar and POS fixed assets", IsSystemAccount = false, IsActive = true, CreatedAt = now, UpdatedAt = now }
            };

            var toInsert = standardAccounts.Where(a => !existingCodes.Contains(a.Code)).ToList();
            if (toInsert.Count > 0)
            {
                context.ChartOfAccounts.AddRange(toInsert);
                context.SaveChanges();
            }

            if (!context.JournalVouchers.AsNoTracking().Any())
            {
                var acctLookup = context.ChartOfAccounts.AsNoTracking()
                    .ToDictionary(a => a.Code, a => a, StringComparer.OrdinalIgnoreCase);

                if (acctLookup.TryGetValue("1001", out var cashAcct) &&
                    acctLookup.TryGetValue("1002", out var bankAcct) &&
                    acctLookup.TryGetValue("3001", out var equityAcct) &&
                    acctLookup.TryGetValue("1500", out var equipAcct))
                {
                    var jv1 = new JournalVoucher
                    {
                        VoucherNumber = "JV-2026-001",
                        VoucherDate = new DateTime(2026, 4, 1),
                        VoucherType = "Capital",
                        Narration = "Initial Capital infusion by restaurant partners into Bank & Cash",
                        TotalAmount = 500000.00m,
                        CreatedBy = "pirnav",
                        Status = "Posted",
                        CreatedAt = new DateTime(2026, 4, 1, 9, 0, 0),
                        UpdatedAt = new DateTime(2026, 4, 1, 9, 0, 0),
                        Lines = new List<JournalVoucherLine>
                        {
                            new() { AccountId = cashAcct.AccountId, AccountCode = cashAcct.Code, AccountName = cashAcct.AccountName, Description = "Opening drawer cash capital", DebitAmount = 50000.00m, CreditAmount = 0m },
                            new() { AccountId = bankAcct.AccountId, AccountCode = bankAcct.Code, AccountName = bankAcct.AccountName, Description = "Partner capital bank deposit", DebitAmount = 450000.00m, CreditAmount = 0m },
                            new() { AccountId = equityAcct.AccountId, AccountCode = equityAcct.Code, AccountName = equityAcct.AccountName, Description = "Partners equity contribution", DebitAmount = 0m, CreditAmount = 500000.00m }
                        }
                    };

                    var jv2 = new JournalVoucher
                    {
                        VoucherNumber = "JV-2026-002",
                        VoucherDate = new DateTime(2026, 4, 5),
                        VoucherType = "Asset Purchase",
                        Narration = "Kitchen equipment, espresso bar & POS hardware setup",
                        TotalAmount = 120000.00m,
                        CreatedBy = "pirnav",
                        Status = "Posted",
                        CreatedAt = new DateTime(2026, 4, 5, 11, 30, 0),
                        UpdatedAt = new DateTime(2026, 4, 5, 11, 30, 0),
                        Lines = new List<JournalVoucherLine>
                        {
                            new() { AccountId = equipAcct.AccountId, AccountCode = equipAcct.Code, AccountName = equipAcct.AccountName, Description = "Commercial kitchen ovens & POS terminals", DebitAmount = 120000.00m, CreditAmount = 0m },
                            new() { AccountId = bankAcct.AccountId, AccountCode = bankAcct.Code, AccountName = bankAcct.AccountName, Description = "Payment via business bank transfer", DebitAmount = 0m, CreditAmount = 120000.00m }
                        }
                    };

                    context.JournalVouchers.AddRange(jv1, jv2);
                    context.SaveChanges();
                }
            }

            if (!context.DailyCashBankRegisters.AsNoTracking().Any())
            {
                var today = DateTime.Today;
                context.DailyCashBankRegisters.Add(new DailyCashBankRegister
                {
                    BusinessDate = today,
                    OpeningCashFloat = 5000.00m,
                    OpeningBankBalance = 25000.00m,
                    TotalOpeningBalance = 30000.00m,
                    ShiftStatus = "Open",
                    ShiftOpenedAt = today.AddHours(8),
                    OpenedBy = "pirnav",
                    Notes = "Brought forward at 08:00 AM shift start",
                    CreatedAt = now,
                    UpdatedAt = now
                });
                context.SaveChanges();
            }
        }
        catch
        {
            // Keep initialization resilient if accounting tables are temporarily locked
        }
    }

    private static void EnsureTablesSchema(AppDbContext context)
    {
        try
        {
            context.Database.EnsureCreated();
        }
        catch { }

        try
        {
            var conn = context.Database.GetDbConnection();
            if (conn.State != System.Data.ConnectionState.Open)
            {
                conn.Open();
            }

            SafeExecuteSql(conn, "ALTER DATABASE DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;");
            SafeExecuteSql(conn, @"
                CREATE TABLE IF NOT EXISTS `restaurant_settings` (
                    `id` INT AUTO_INCREMENT PRIMARY KEY,
                    `restaurant_name` VARCHAR(200) NOT NULL DEFAULT 'AVSR FOOD COURT',
                    `tagline` VARCHAR(255) NULL,
                    `contact_number` VARCHAR(50) NULL,
                    `address` VARCHAR(255) NULL,
                    `gstin` VARCHAR(50) NULL,
                    `restaurant_logo` LONGTEXT NULL,
                    `food_gst_rate` DECIMAL(5,2) DEFAULT 5.00,
                    `service_charge_rate` DECIMAL(5,2) DEFAULT 5.00,
                    `service_charge_enabled` TINYINT(1) DEFAULT 1,
                    `rounding_mode` VARCHAR(20) DEFAULT 'nearest',
                    `currency` VARCHAR(10) DEFAULT '₹',
                    `receipt_header` VARCHAR(255) NULL,
                    `receipt_footer` VARCHAR(255) NULL,
                    `selected_qr_id` VARCHAR(50) NULL,
                    `payment_qrs` LONGTEXT NULL,
                    `show_logo_on_receipt` TINYINT(1) DEFAULT 1,
                    `show_address_on_receipt` TINYINT(1) DEFAULT 1,
                    `show_gst_breakdown` TINYINT(1) DEFAULT 1,
                    `low_stock_alerts_enabled` TINYINT(1) DEFAULT 1,
                    `display_theme` VARCHAR(50) DEFAULT 'royal-saffron',
                    `restaurant_id` VARCHAR(100) NULL,
                    `accent_color` VARCHAR(20) NULL,
                    `updated_by` VARCHAR(100) NULL,
                    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;");
            EnsureColumnExists(conn, "restaurant_settings", "restaurant_id", "VARCHAR(100) NULL");
            EnsureColumnExists(conn, "restaurant_settings", "accent_color", "VARCHAR(20) NULL");
            EnsureColumnExists(conn, "restaurant_settings", "updated_by", "VARCHAR(100) NULL");
            SafeExecuteSql(conn, @"
                INSERT INTO `restaurant_settings` (
                    `id`, `restaurant_name`, `tagline`, `contact_number`, `address`, `gstin`,
                    `food_gst_rate`, `service_charge_rate`, `service_charge_enabled`,
                    `rounding_mode`, `currency`, `receipt_header`, `receipt_footer`,
                    `display_theme`
                )
                SELECT 1, 'AVSR FOOD COURT', 'Restaurant Management & Fine Dining', '+91 98450 12345', 'Main Road, Near Tech Park, Hyderabad, India', '36AABCA1234F1Z5', 5.00, 5.00, 1, 'nearest', '₹', 'Welcome to AVSR Food Court!', 'Thank you for dining with us. Visit again!', 'royal-saffron'
                FROM DUAL
                WHERE NOT EXISTS (SELECT 1 FROM `restaurant_settings` WHERE `id` = 1);");
            SafeExecuteSql(conn, @"
                CREATE TABLE IF NOT EXISTS `restaurant_theme_settings` (
                    `restaurant_id` BIGINT NOT NULL,
                    `accent_color` VARCHAR(7) NOT NULL DEFAULT '#f59e0b',
                    `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                    `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
                    `updated_by` BIGINT NOT NULL,
                    PRIMARY KEY (`restaurant_id`),
                    KEY `ix_restaurant_theme_settings_updated_by` (`updated_by`),
                    CONSTRAINT `ck_restaurant_theme_settings_hex` CHECK (`accent_color` REGEXP '^#[0-9A-Fa-f]{6}$')
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;");
            SafeExecuteSql(conn, "SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci;");
            SafeExecuteSql(conn, "SET collation_connection = utf8mb4_unicode_ci;");
            SafeExecuteSql(conn, @"
                CREATE TABLE IF NOT EXISTS `salary_payments` (
                    `payment_id` BIGINT NOT NULL AUTO_INCREMENT,
                    `staff_id` BIGINT NULL,
                    `staff_name` VARCHAR(100) NOT NULL,
                    `amount` DECIMAL(18,2) NOT NULL,
                    `paid_on` DATE NOT NULL,
                    `salary_period` CHAR(7) NOT NULL,
                    `payment_method` VARCHAR(40) NOT NULL,
                    `notes` VARCHAR(255) NULL,
                    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    PRIMARY KEY (`payment_id`),
                    INDEX `ix_salary_payments_staff_paid_on` (`staff_id`, `paid_on`)
                ) ENGINE=InnoDB;");
            SafeExecuteSql(conn, @"
                CREATE TABLE IF NOT EXISTS `inventory_purchase_records` (
                    `purchase_id` BIGINT NOT NULL AUTO_INCREMENT,
                    `item_id` BIGINT NULL,
                    `name` VARCHAR(100) NOT NULL,
                    `category` VARCHAR(100) NOT NULL DEFAULT '',
                    `subcategory` VARCHAR(100) NOT NULL DEFAULT '',
                    `supplier` VARCHAR(150) NOT NULL DEFAULT '',
                    `quantity` DECIMAL(18,3) NOT NULL,
                    `unit` VARCHAR(50) NOT NULL,
                    `unit_cost` DECIMAL(18,2) NOT NULL,
                    `department` VARCHAR(10) NOT NULL DEFAULT 'dine',
                    `purchase_date` DATE NOT NULL,
                    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    PRIMARY KEY (`purchase_id`),
                    INDEX `ix_inventory_purchase_records_department_date` (`department`, `purchase_date`)
                ) ENGINE=InnoDB;");

            using (var cmd = conn.CreateCommand())
            {
                cmd.CommandText = "SET FOREIGN_KEY_CHECKS = 0;";
                cmd.ExecuteNonQuery();

                // 1. Find and drop all foreign key constraints across the database
                cmd.CommandText = @"
                    SELECT TABLE_NAME, CONSTRAINT_NAME 
                    FROM information_schema.TABLE_CONSTRAINTS 
                    WHERE CONSTRAINT_TYPE = 'FOREIGN KEY' AND TABLE_SCHEMA = DATABASE()";

                var fks = new List<(string Table, string Fk)>();
                using (var reader = cmd.ExecuteReader())
                {
                    while (reader.Read())
                    {
                        fks.Add((reader.GetString(0), reader.GetString(1)));
                    }
                }

                foreach (var fk in fks)
                {
                    try
                    {
                        using var dropCmd = conn.CreateCommand();
                        dropCmd.CommandText = $"ALTER TABLE `{fk.Table}` DROP FOREIGN KEY `{fk.Fk}`;";
                        dropCmd.ExecuteNonQuery();
                    }
                    catch { }
                }

                // 2. Ensure all tables have nullable branch_id, outlet_id, created_by, updated_by and matching utf8mb4_unicode_ci collation
                string[] allTables = new[]
                {
                    "users", "menu_items", "staff_persons", "restaurant_tables", "kot_orders",
                    "kot_order_items", "restaurant_orders", "order_items", "roles", "dining_tables",
                    "dining_sections", "menu_categories", "staff", "kitchen_stations", "kitchen_order_tickets",
                    "suppliers", "customers", "reservations", "ingredients", "purchase_orders",
                    "attendances", "promotions", "delivery_orders", "invoices", "invoice_payments",
                    "password_reset_tokens", "inventory_purchases", "salary_payments", "inventory_transactions"
                };
                foreach (var tbl in allTables)
                {
                    SafeExecuteSql(conn, $"ALTER TABLE `{tbl}` CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;");
                    EnsureColumnExists(conn, tbl, "branch_id", "BIGINT NULL DEFAULT NULL");
                    SafeExecuteSql(conn, $"ALTER TABLE `{tbl}` MODIFY COLUMN `branch_id` BIGINT NULL DEFAULT NULL;");
                    EnsureColumnExists(conn, tbl, "outlet_id", "BIGINT NULL DEFAULT 1");
                    SafeExecuteSql(conn, $"ALTER TABLE `{tbl}` MODIFY COLUMN `outlet_id` BIGINT NULL DEFAULT 1;");
                    EnsureColumnExists(conn, tbl, "created_by", "BIGINT NULL DEFAULT NULL");
                    SafeExecuteSql(conn, $"ALTER TABLE `{tbl}` MODIFY COLUMN `created_by` BIGINT NULL DEFAULT NULL;");
                    EnsureColumnExists(conn, tbl, "updated_by", "BIGINT NULL DEFAULT NULL");
                    SafeExecuteSql(conn, $"ALTER TABLE `{tbl}` MODIFY COLUMN `updated_by` BIGINT NULL DEFAULT NULL;");
                }

                cmd.CommandText = "SET FOREIGN_KEY_CHECKS = 1;";
                cmd.ExecuteNonQuery();
            }

            // Primary key column renames for legacy tables
            SafeExecuteSql(conn, "ALTER TABLE `menu_items` RENAME COLUMN `id` TO `menu_item_id`;");
            SafeExecuteSql(conn, "ALTER TABLE `menu_items` RENAME COLUMN `item_id` TO `menu_item_id`;");
            SafeExecuteSql(conn, "ALTER TABLE `menu_items` CHANGE COLUMN `id` `menu_item_id` BIGINT NOT NULL AUTO_INCREMENT;");
            SafeExecuteSql(conn, "ALTER TABLE `menu_items` CHANGE COLUMN `item_id` `menu_item_id` BIGINT NOT NULL AUTO_INCREMENT;");
            SafeExecuteSql(conn, "ALTER TABLE `staff_persons` RENAME COLUMN `id` TO `staff_id`;");
            SafeExecuteSql(conn, "ALTER TABLE `staff_persons` CHANGE COLUMN `id` `staff_id` BIGINT NOT NULL AUTO_INCREMENT;");
            SafeExecuteSql(conn, "ALTER TABLE `restaurant_tables` RENAME COLUMN `id` TO `table_id`;");
            SafeExecuteSql(conn, "ALTER TABLE `restaurant_tables` CHANGE COLUMN `id` `table_id` BIGINT NOT NULL AUTO_INCREMENT;");
            SafeExecuteSql(conn, "ALTER TABLE `kot_orders` RENAME COLUMN `id` TO `order_id`;");
            SafeExecuteSql(conn, "ALTER TABLE `kot_orders` CHANGE COLUMN `id` `order_id` BIGINT NOT NULL AUTO_INCREMENT;");
            SafeExecuteSql(conn, "ALTER TABLE `restaurant_orders` RENAME COLUMN `id` TO `order_id`;");
            SafeExecuteSql(conn, "ALTER TABLE `restaurant_orders` CHANGE COLUMN `id` `order_id` BIGINT NOT NULL AUTO_INCREMENT;");
            SafeExecuteSql(conn, "ALTER TABLE `order_items` RENAME COLUMN `id` TO `order_item_id`;");
            SafeExecuteSql(conn, "ALTER TABLE `order_items` CHANGE COLUMN `id` `order_item_id` BIGINT NOT NULL AUTO_INCREMENT;");

            // Legacy column defaults for pre-existing tables
            EnsureColumnExists(conn, "invoices", "created_at", "DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP");
            EnsureColumnExists(conn, "invoices", "updated_at", "DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP");
            EnsureColumnExists(conn, "invoice_payments", "paid_at", "DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP");
            EnsureColumnExists(conn, "customers", "created_at", "DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP");
            EnsureColumnExists(conn, "customers", "updated_at", "DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP");
            EnsureReservationColumns(conn);

            EnsureColumnExists(conn, "ingredients", "name", "VARCHAR(100) NOT NULL DEFAULT ''");
            EnsureColumnExists(conn, "ingredients", "ingredient_name", "VARCHAR(150) NULL DEFAULT ''");
            EnsureColumnExists(conn, "ingredients", "cost_per_unit", "DECIMAL(18,2) NOT NULL DEFAULT 0.00");
            EnsureColumnExists(conn, "inventory_transactions", "note", "VARCHAR(255) NULL");
            EnsureColumnExists(conn, "inventory_transactions", "notes", "VARCHAR(255) NULL");
            EnsureColumnExists(conn, "inventory_transactions", "created_at", "DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP");
            EnsureColumnExists(conn, "inventory_transactions", "updated_at", "DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP");
            EnsureColumnExists(conn, "inventory_transactions", "transaction_date", "DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP");
            EnsureColumnExists(conn, "inventory_transactions", "unit_cost", "DECIMAL(18,2) NOT NULL DEFAULT 0.00");
            EnsureColumnExists(conn, "inventory_transactions", "txn_type", "VARCHAR(30) NOT NULL DEFAULT 'usage'");
            EnsureColumnExists(conn, "inventory_transactions", "quantity", "DECIMAL(18,2) NOT NULL DEFAULT 0.00");
            EnsureColumnExists(conn, "inventory_transactions", "remarks", "VARCHAR(255) NULL");
            EnsureColumnExists(conn, "inventory_transactions", "txn_date", "DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP");
            EnsureColumnExists(conn, "inventory_transactions", "balance_after", "DECIMAL(18,3) NOT NULL DEFAULT 0.00");
            SafeExecuteSql(conn, "ALTER TABLE `inventory_transactions` MODIFY COLUMN `balance_after` DECIMAL(18,3) NULL DEFAULT 0.00;");
            SafeExecuteSql(conn, "ALTER TABLE `inventory_transactions` MODIFY COLUMN `txn_type` VARCHAR(50) NOT NULL DEFAULT 'usage';");
            EnsureColumnExists(conn, "ingredients", "reorder_level", "DECIMAL(18,2) NOT NULL DEFAULT 5.00");
            EnsureColumnExists(conn, "ingredients", "unit", "VARCHAR(20) NOT NULL DEFAULT 'KG'");
            EnsureColumnExists(conn, "ingredients", "current_stock", "DECIMAL(18,2) NOT NULL DEFAULT 0.00");
            EnsureColumnExists(conn, "ingredients", "minimum_threshold", "DECIMAL(18,2) NOT NULL DEFAULT 5.00");
            EnsureColumnExists(conn, "ingredients", "unit_cost", "DECIMAL(18,2) NOT NULL DEFAULT 0.00");
            EnsureColumnExists(conn, "ingredients", "category", "VARCHAR(100) NULL DEFAULT 'General'");
            EnsureColumnExists(conn, "ingredients", "subcategory", "VARCHAR(100) NULL DEFAULT ''");
            EnsureColumnExists(conn, "ingredients", "supplier", "VARCHAR(150) NULL DEFAULT 'Local Supplier'");
            EnsureColumnExists(conn, "ingredients", "mrp", "DECIMAL(10,2) NULL DEFAULT 0.00");
            EnsureColumnExists(conn, "ingredients", "ingredient_code", "VARCHAR(30) NULL");
            EnsureColumnExists(conn, "ingredients", "is_active", "TINYINT(1) NOT NULL DEFAULT 1");
            EnsureColumnExists(conn, "ingredients", "deleted_at", "DATETIME NULL");
            SafeExecuteSql(conn, "ALTER TABLE `ingredients` MODIFY COLUMN `cost_per_unit` DECIMAL(18,2) NOT NULL DEFAULT 0.00;");
            EnsureColumnExists(conn, "ingredients", "created_at", "DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP");
            EnsureColumnExists(conn, "ingredients", "updated_at", "DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP");
            EnsureColumnExists(conn, "ingredients", "used_quantity", "DECIMAL(18,2) NOT NULL DEFAULT 0.00");
            EnsureColumnExists(conn, "ingredients", "item_type", "VARCHAR(100) NULL DEFAULT ''");

            EnsureColumnExists(conn, "suppliers", "created_at", "DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP");
            EnsureColumnExists(conn, "purchase_orders", "created_at", "DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP");
            EnsureColumnExists(conn, "purchase_orders", "updated_at", "DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP");
            EnsureColumnExists(conn, "attendances", "check_in", "DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP");
            EnsureColumnExists(conn, "attendances", "branch_id", "BIGINT NULL");
            EnsureColumnExists(conn, "attendances", "break_start", "DATETIME NULL");
            EnsureColumnExists(conn, "attendances", "break_end", "DATETIME NULL");
            EnsureColumnExists(conn, "attendances", "break_minutes", "INT NOT NULL DEFAULT 0");
            EnsureColumnExists(conn, "attendances", "net_minutes", "INT NOT NULL DEFAULT 0");
            EnsureColumnExists(conn, "attendances", "overtime_minutes", "INT NOT NULL DEFAULT 0");
            EnsureColumnExists(conn, "attendances", "edited_by_user_id", "BIGINT NULL");
            EnsureColumnExists(conn, "attendances", "edited_at", "DATETIME NULL");
            EnsureColumnExists(conn, "attendances", "edit_reason", "VARCHAR(300) NULL");
            SafeExecuteSql(conn, "CREATE INDEX `idx_attendances_branch_checkin` ON `attendances` (`branch_id`, `check_in`);");
            EnsureColumnExists(conn, "promotions", "valid_until", "DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP");
            EnsureColumnExists(conn, "delivery_orders", "created_at", "DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP");

            SafeExecuteSql(conn, "ALTER TABLE `restaurant_tables` MODIFY COLUMN `table_number` VARCHAR(50) NULL DEFAULT '';");
            SafeExecuteSql(conn, "ALTER TABLE `dining_tables` MODIFY COLUMN `table_number` VARCHAR(50) NULL DEFAULT '';");
            SafeExecuteSql(conn, "ALTER TABLE `dining_tables` MODIFY COLUMN `section_id` BIGINT NULL DEFAULT 1;");
            SafeExecuteSql(conn, "ALTER TABLE `dining_tables` MODIFY COLUMN `assigned_waiter_id` BIGINT NULL DEFAULT NULL;");
            SafeExecuteSql(conn, "ALTER TABLE `staff` MODIFY COLUMN `name` VARCHAR(100) NULL DEFAULT '';");
            SafeExecuteSql(conn, "ALTER TABLE `menu_items` MODIFY COLUMN `name` VARCHAR(100) NULL DEFAULT '';");
            SafeExecuteSql(conn, "ALTER TABLE `menu_items` MODIFY COLUMN `item_name` VARCHAR(100) NULL DEFAULT '';");

            // users ALTER TABLE
            EnsureColumnExists(conn, "users", "role_id", "BIGINT NOT NULL DEFAULT 1");
            EnsureColumnExists(conn, "users", "branch_id", "BIGINT NULL DEFAULT NULL");
            EnsureColumnExists(conn, "users", "user_name", "VARCHAR(60) NOT NULL DEFAULT ''");
            EnsureColumnExists(conn, "users", "password", "VARCHAR(255) NULL");
            EnsureColumnExists(conn, "users", "confirm_password", "VARCHAR(255) NULL");
            EnsureColumnExists(conn, "users", "password_hash", "VARCHAR(255) NOT NULL DEFAULT ''");
            EnsureColumnExists(conn, "users", "full_name", "VARCHAR(100) NULL");
            EnsureColumnExists(conn, "users", "email", "VARCHAR(100) NOT NULL DEFAULT ''");
            EnsureColumnExists(conn, "users", "phone", "VARCHAR(20) NULL");
            EnsureColumnExists(conn, "users", "pin_code", "VARCHAR(10) NULL");
            EnsureColumnExists(conn, "users", "is_active", "TINYINT(1) NOT NULL DEFAULT 1");
            EnsureColumnExists(conn, "users", "last_login", "DATETIME NULL");
            EnsureColumnExists(conn, "users", "deleted_at", "DATETIME NULL");
            EnsureColumnExists(conn, "users", "created_at", "DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP");
            EnsureColumnExists(conn, "users", "updated_at", "DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP");
            EnsureColumnExists(conn, "users", "failed_login_attempts", "INT NOT NULL DEFAULT 0");
            EnsureColumnExists(conn, "users", "lockout_until", "DATETIME NULL");
            EnsureColumnExists(conn, "users", "last_failed_login_at", "DATETIME NULL");
            EnsureColumnExists(conn, "users", "mfa_enabled", "TINYINT(1) NOT NULL DEFAULT 0");
            EnsureColumnExists(conn, "users", "mfa_secret_encrypted", "VARCHAR(512) NULL");
            EnsureColumnExists(conn, "users", "mfa_recovery_codes_json", "TEXT NULL");
            EnsureColumnExists(conn, "users", "mfa_enrolled_at", "DATETIME NULL");

            EnsureColumnExists(conn, "audit_logs", "username", "VARCHAR(100) NULL DEFAULT 'System'");
            EnsureColumnExists(conn, "audit_logs", "severity", "VARCHAR(20) NOT NULL DEFAULT 'INFO'");

            // roles ALTER TABLE
            EnsureColumnExists(conn, "roles", "role_name", "VARCHAR(50) NOT NULL DEFAULT ''");
            EnsureColumnExists(conn, "roles", "description", "VARCHAR(255) NULL");
            EnsureColumnExists(conn, "roles", "is_active", "TINYINT(1) NOT NULL DEFAULT 1");
            EnsureColumnExists(conn, "roles", "deleted_at", "DATETIME NULL");
            EnsureColumnExists(conn, "roles", "created_at", "DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP");
            EnsureColumnExists(conn, "roles", "updated_at", "DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP");

            // menu_items ALTER TABLE
            EnsureColumnExists(conn, "menu_items", "dish_name", "VARCHAR(100) NOT NULL DEFAULT ''");
            EnsureColumnExists(conn, "menu_items", "category", "VARCHAR(100) NOT NULL DEFAULT ''");
            EnsureColumnExists(conn, "menu_items", "subcategory", "VARCHAR(100) NULL");
            EnsureColumnExists(conn, "menu_items", "price", "DECIMAL(18,2) NOT NULL DEFAULT 0.00");
            EnsureColumnExists(conn, "menu_items", "dietary_type", "VARCHAR(20) NULL DEFAULT 'N/A'");
            EnsureColumnExists(conn, "menu_items", "spice_level", "INT NOT NULL DEFAULT 0");
            EnsureColumnExists(conn, "menu_items", "prep_time_minutes", "INT NULL DEFAULT 15");
            EnsureColumnExists(conn, "menu_items", "short_description", "VARCHAR(500) NULL");
            EnsureColumnExists(conn, "menu_items", "image_url", "VARCHAR(255) NULL");
            EnsureColumnExists(conn, "menu_items", "is_chefs_special", "TINYINT(1) NOT NULL DEFAULT 0");
            EnsureColumnExists(conn, "menu_items", "is_available", "TINYINT(1) NOT NULL DEFAULT 1");
            EnsureColumnExists(conn, "menu_items", "recipe_json", "LONGTEXT NULL");
            EnsureColumnExists(conn, "menu_items", "serving_measure", "VARCHAR(50) NULL");
            EnsureColumnExists(conn, "menu_items", "drink_type", "VARCHAR(30) NULL");
            EnsureColumnExists(conn, "menu_items", "alcohol_pct", "DECIMAL(5,2) NULL");
            EnsureColumnExists(conn, "menu_items", "is_bar_item", "TINYINT(1) NOT NULL DEFAULT 0");
            EnsureColumnExists(conn, "menu_items", "branch_id", "BIGINT NULL");
            EnsureColumnExists(conn, "menu_items", "created_at", "DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP");
            EnsureColumnExists(conn, "menu_items", "updated_at", "DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP");
            EnsureColumnExists(conn, "menu_items", "deleted_at", "DATETIME NULL");

            // staff_persons ALTER TABLE
            EnsureColumnExists(conn, "staff_persons", "full_name", "VARCHAR(100) NOT NULL DEFAULT ''");
            EnsureColumnExists(conn, "staff_persons", "role_title", "VARCHAR(50) NOT NULL DEFAULT ''");
            EnsureColumnExists(conn, "staff_persons", "department", "VARCHAR(50) NOT NULL DEFAULT 'Dining / Service'");
            EnsureColumnExists(conn, "staff_persons", "base_salary", "DECIMAL(18,2) NOT NULL DEFAULT 25000.00");
            EnsureColumnExists(conn, "staff_persons", "phone", "VARCHAR(20) NOT NULL DEFAULT ''");
            EnsureColumnExists(conn, "staff_persons", "shift", "VARCHAR(50) NOT NULL DEFAULT ''");
            EnsureColumnExists(conn, "staff_persons", "is_active", "TINYINT(1) NOT NULL DEFAULT 1");
            EnsureColumnExists(conn, "staff_persons", "created_at", "DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP");
            EnsureColumnExists(conn, "staff_persons", "updated_at", "DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP");
            EnsureColumnExists(conn, "staff_persons", "deleted_at", "DATETIME NULL");

            // restaurant_tables ALTER TABLE
            EnsureColumnExists(conn, "restaurant_tables", "table_name", "VARCHAR(50) NOT NULL DEFAULT ''");
            EnsureColumnExists(conn, "restaurant_tables", "section_area", "VARCHAR(50) NOT NULL DEFAULT 'Main Hall'");
            EnsureColumnExists(conn, "restaurant_tables", "capacity_chairs", "INT NOT NULL DEFAULT 4");
            EnsureColumnExists(conn, "restaurant_tables", "occupied_chairs", "INT NOT NULL DEFAULT 0");
            EnsureColumnExists(conn, "restaurant_tables", "status", "VARCHAR(50) NOT NULL DEFAULT 'VACANT'");
            SafeExecuteSql(conn, "ALTER TABLE `restaurant_tables` MODIFY COLUMN `status` VARCHAR(50) NOT NULL DEFAULT 'VACANT';");
            EnsureColumnExists(conn, "restaurant_tables", "assigned_server_id", "BIGINT NULL");
            EnsureColumnExists(conn, "restaurant_tables", "created_at", "DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP");
            EnsureColumnExists(conn, "restaurant_tables", "updated_at", "DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP");
            EnsureColumnExists(conn, "restaurant_tables", "deleted_at", "DATETIME NULL");

            // kot_orders ALTER TABLE
            EnsureColumnExists(conn, "kot_orders", "table_id", "BIGINT NULL");
            EnsureColumnExists(conn, "kot_orders", "table_name", "VARCHAR(50) NOT NULL DEFAULT ''");
            EnsureColumnExists(conn, "kot_orders", "section_area", "VARCHAR(50) NOT NULL DEFAULT 'Main Hall'");
            EnsureColumnExists(conn, "kot_orders", "server_name", "VARCHAR(100) NOT NULL DEFAULT ''");
            EnsureColumnExists(conn, "kot_orders", "order_status", "VARCHAR(30) NOT NULL DEFAULT 'PENDING'");
            EnsureColumnExists(conn, "kot_orders", "order_received_at", "DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP");
            EnsureColumnExists(conn, "kot_orders", "created_at", "DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP");
            EnsureColumnExists(conn, "kot_orders", "updated_at", "DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP");
            EnsureColumnExists(conn, "kot_orders", "deleted_at", "DATETIME NULL");

            // restaurant_orders ALTER TABLE
            EnsureColumnExists(conn, "restaurant_orders", "is_active", "TINYINT(1) NOT NULL DEFAULT 1");
            EnsureColumnExists(conn, "restaurant_orders", "is_deleted", "TINYINT(1) NOT NULL DEFAULT 0");
            EnsureColumnExists(conn, "restaurant_orders", "order_number", "VARCHAR(30) NOT NULL DEFAULT 'ORD-1001'");
            EnsureColumnExists(conn, "restaurant_orders", "outlet_id", "BIGINT NOT NULL DEFAULT 1");
            EnsureColumnExists(conn, "restaurant_orders", "order_type", "VARCHAR(30) NOT NULL DEFAULT 'DineIn'");
            EnsureColumnExists(conn, "restaurant_orders", "dining_table_id", "BIGINT NULL");
            EnsureColumnExists(conn, "restaurant_orders", "guests_count", "INT NOT NULL DEFAULT 1");
            EnsureColumnExists(conn, "restaurant_orders", "order_status", "VARCHAR(20) NOT NULL DEFAULT 'Active'");
            EnsureColumnExists(conn, "restaurant_orders", "created_by", "BIGINT NULL");
            EnsureColumnExists(conn, "restaurant_orders", "updated_by", "BIGINT NULL");
            EnsureColumnExists(conn, "restaurant_orders", "created_at", "DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP");
            EnsureColumnExists(conn, "restaurant_orders", "updated_at", "DATETIME NULL");
            EnsureColumnExists(conn, "restaurant_orders", "special_instructions", "TEXT NULL");
            EnsureColumnExists(conn, "restaurant_orders", "booking_id", "BIGINT NULL");
            EnsureColumnExists(conn, "restaurant_orders", "waiter_id", "BIGINT NULL");

            // order_items ALTER TABLE
            EnsureColumnExists(conn, "order_items", "is_active", "TINYINT(1) NOT NULL DEFAULT 1");
            EnsureColumnExists(conn, "order_items", "is_deleted", "TINYINT(1) NOT NULL DEFAULT 0");
            EnsureColumnExists(conn, "order_items", "kot_id", "BIGINT NULL DEFAULT NULL");
            EnsureColumnExists(conn, "order_items", "menu_item_id", "BIGINT NOT NULL DEFAULT 1");
            EnsureColumnExists(conn, "order_items", "item_name", "VARCHAR(150) NOT NULL DEFAULT ''");
            EnsureColumnExists(conn, "order_items", "unit_price", "DECIMAL(18,2) NOT NULL DEFAULT 0.00");
            EnsureColumnExists(conn, "order_items", "quantity", "INT NOT NULL DEFAULT 1");
            EnsureColumnExists(conn, "order_items", "total_price", "DECIMAL(18,2) NOT NULL DEFAULT 0.00");
            EnsureColumnExists(conn, "order_items", "item_status", "VARCHAR(30) NOT NULL DEFAULT 'Queued'");
            EnsureColumnExists(conn, "order_items", "created_by", "BIGINT NULL");
            EnsureColumnExists(conn, "order_items", "updated_by", "BIGINT NULL");
            EnsureColumnExists(conn, "order_items", "created_at", "DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP");
            EnsureColumnExists(conn, "order_items", "updated_at", "DATETIME NULL");
            EnsureColumnExists(conn, "order_items", "preparation_notes", "TEXT NULL");
            EnsureColumnExists(conn, "order_items", "variant_id", "BIGINT NULL");

            CreateAllTables(conn);

            // Verify menu_items schema
            try { _ = context.MenuItems.AsNoTracking().Take(1).ToList(); }
            catch
            {
                SafeExecuteSql(conn, "SET FOREIGN_KEY_CHECKS = 0; DROP TABLE IF EXISTS `menu_items`; SET FOREIGN_KEY_CHECKS = 1;");
                CreateAllTables(conn);
            }

            // Verify staff_persons schema
            try { _ = context.StaffPersons.AsNoTracking().Take(1).ToList(); }
            catch
            {
                SafeExecuteSql(conn, "SET FOREIGN_KEY_CHECKS = 0; DROP TABLE IF EXISTS `staff_persons`; SET FOREIGN_KEY_CHECKS = 1;");
                CreateAllTables(conn);
            }

            // Verify restaurant_tables schema
            try { _ = context.RestaurantTables.AsNoTracking().Take(1).ToList(); }
            catch
            {
                SafeExecuteSql(conn, "SET FOREIGN_KEY_CHECKS = 0; DROP TABLE IF EXISTS `restaurant_tables`; SET FOREIGN_KEY_CHECKS = 1;");
                CreateAllTables(conn);
            }

            // Ensure restaurant_orders and order_items schema
            EnsureOrderAndItemSchema(conn);

            // Verify kot_orders schema
            try { _ = context.KotOrders.AsNoTracking().Take(1).ToList(); }
            catch
            {
                SafeExecuteSql(conn, "SET FOREIGN_KEY_CHECKS = 0; DROP TABLE IF EXISTS `kot_orders`; SET FOREIGN_KEY_CHECKS = 1;");
                CreateAllTables(conn);
            }

            // Verify restaurant_orders schema
            EnsureOrderAndItemSchema(conn);
            try { _ = context.Orders.AsNoTracking().Take(1).ToList(); }
            catch
            {
                SafeExecuteSql(conn, "SET FOREIGN_KEY_CHECKS = 0; DROP TABLE IF EXISTS `order_items`; DROP TABLE IF EXISTS `restaurant_orders`; SET FOREIGN_KEY_CHECKS = 1;");
                CreateAllTables(conn);
                EnsureOrderAndItemSchema(conn);
            }

            // Fix legacy item_id column on order_items if present from older schema
            SafeExecuteSql(conn, "ALTER TABLE `order_items` MODIFY COLUMN `item_id` BIGINT NULL DEFAULT NULL;");

            // Verify invoices schema
            EnsureInvoiceSchema(conn);
            try { _ = context.Invoices.AsNoTracking().Take(1).ToList(); }
            catch
            {
                CreateAllTables(conn);
                EnsureInvoiceSchema(conn);
            }

            // Ensure customer portal authentication columns and tables exist BEFORE probing Customers via EF Core
            EnsureCustomerAuthSchema(conn);
            try
            {
                _ = context.Customers.AsNoTracking().Take(1).ToList();
                _ = context.CustomerOtpTokens.AsNoTracking().Take(1).ToList();
                _ = context.CustomerRefreshTokens.AsNoTracking().Take(1).ToList();
            }
            catch
            {
                CreateAllTables(conn);
                EnsureCustomerAuthSchema(conn);
            }

            // Verify reservations schema
            try { _ = context.Reservations.AsNoTracking().Take(1).ToList(); }
            catch
            {
                SafeExecuteSql(conn, "SET FOREIGN_KEY_CHECKS = 0; DROP TABLE IF EXISTS `reservations`; SET FOREIGN_KEY_CHECKS = 1;");
                CreateAllTables(conn);
            }

            // Verify ingredients schema
            try { _ = context.Ingredients.AsNoTracking().Take(1).ToList(); }
            catch
            {
                SafeExecuteSql(conn, "SET FOREIGN_KEY_CHECKS = 0; DROP TABLE IF EXISTS `ingredients`; SET FOREIGN_KEY_CHECKS = 1;");
                CreateAllTables(conn);
            }

            // Verify suppliers schema
            try { _ = context.Suppliers.AsNoTracking().Take(1).ToList(); }
            catch
            {
                SafeExecuteSql(conn, "SET FOREIGN_KEY_CHECKS = 0; DROP TABLE IF EXISTS `suppliers`; SET FOREIGN_KEY_CHECKS = 1;");
                CreateAllTables(conn);
            }

            // Verify purchase_orders schema
            try { _ = context.PurchaseOrders.AsNoTracking().Take(1).ToList(); }
            catch
            {
                SafeExecuteSql(conn, "SET FOREIGN_KEY_CHECKS = 0; DROP TABLE IF EXISTS `purchase_orders`; SET FOREIGN_KEY_CHECKS = 1;");
                CreateAllTables(conn);
            }

            // Verify attendances schema without dropping existing attendance data
            try { _ = context.Attendances.AsNoTracking().Take(1).ToList(); }
            catch
            {
                CreateAllTables(conn);
                EnsureColumnExists(conn, "attendances", "branch_id", "BIGINT NULL");
                EnsureColumnExists(conn, "attendances", "break_start", "DATETIME NULL");
                EnsureColumnExists(conn, "attendances", "break_end", "DATETIME NULL");
                EnsureColumnExists(conn, "attendances", "break_minutes", "INT NOT NULL DEFAULT 0");
                EnsureColumnExists(conn, "attendances", "net_minutes", "INT NOT NULL DEFAULT 0");
                EnsureColumnExists(conn, "attendances", "overtime_minutes", "INT NOT NULL DEFAULT 0");
                EnsureColumnExists(conn, "attendances", "edited_by_user_id", "BIGINT NULL");
                EnsureColumnExists(conn, "attendances", "edited_at", "DATETIME NULL");
                EnsureColumnExists(conn, "attendances", "edit_reason", "VARCHAR(300) NULL");
            }

            // Verify promotions schema
            try { _ = context.Promotions.AsNoTracking().Take(1).ToList(); }
            catch
            {
                SafeExecuteSql(conn, "SET FOREIGN_KEY_CHECKS = 0; DROP TABLE IF EXISTS `promotions`; SET FOREIGN_KEY_CHECKS = 1;");
                CreateAllTables(conn);
            }

            // Verify delivery_orders schema
            try { _ = context.DeliveryOrders.AsNoTracking().Take(1).ToList(); }
            catch
            {
                SafeExecuteSql(conn, "SET FOREIGN_KEY_CHECKS = 0; DROP TABLE IF EXISTS `delivery_orders`; SET FOREIGN_KEY_CHECKS = 1;");
                CreateAllTables(conn);
            }

            // Verify menu_categories schema
            try { _ = context.MenuCategories.AsNoTracking().Take(1).ToList(); }
            catch
            {
                SafeExecuteSql(conn, "SET FOREIGN_KEY_CHECKS = 0; DROP TABLE IF EXISTS `menu_categories`; SET FOREIGN_KEY_CHECKS = 1;");
                CreateAllTables(conn);
            }

            // Verify staff schema
            try { _ = context.Staff.AsNoTracking().Take(1).ToList(); }
            catch
            {
                SafeExecuteSql(conn, "SET FOREIGN_KEY_CHECKS = 0; DROP TABLE IF EXISTS `staff`; SET FOREIGN_KEY_CHECKS = 1;");
                CreateAllTables(conn);
            }

            // Verify dining_sections schema
            try { _ = context.DiningSections.AsNoTracking().Take(1).ToList(); }
            catch
            {
                SafeExecuteSql(conn, "SET FOREIGN_KEY_CHECKS = 0; DROP TABLE IF EXISTS `dining_sections`; SET FOREIGN_KEY_CHECKS = 1;");
                CreateAllTables(conn);
            }

            // Verify dining_tables schema
            try { _ = context.DiningTables.AsNoTracking().Take(1).ToList(); }
            catch
            {
                SafeExecuteSql(conn, "SET FOREIGN_KEY_CHECKS = 0; DROP TABLE IF EXISTS `dining_tables`; SET FOREIGN_KEY_CHECKS = 1;");
                CreateAllTables(conn);
            }

            // Verify kitchen_stations schema
            try { _ = context.KitchenStations.AsNoTracking().Take(1).ToList(); }
            catch
            {
                SafeExecuteSql(conn, "SET FOREIGN_KEY_CHECKS = 0; DROP TABLE IF EXISTS `kitchen_stations`; SET FOREIGN_KEY_CHECKS = 1;");
                CreateAllTables(conn);
            }

            // Verify kitchen_order_tickets schema
            EnsureColumnExists(conn, "kitchen_order_tickets", "cooking_started_at", "DATETIME NULL");
            try { _ = context.KitchenOrderTickets.AsNoTracking().Take(1).ToList(); }
            catch
            {
                SafeExecuteSql(conn, "SET FOREIGN_KEY_CHECKS = 0; DROP TABLE IF EXISTS `kitchen_order_tickets`; SET FOREIGN_KEY_CHECKS = 1;");
                CreateAllTables(conn);
            }

            // Verify accounting tables schema
            try
            {
                _ = context.ChartOfAccounts.AsNoTracking().Take(1).ToList();
                _ = context.JournalVouchers.AsNoTracking().Take(1).ToList();
                _ = context.JournalVoucherLines.AsNoTracking().Take(1).ToList();
                _ = context.DailyCashBankRegisters.AsNoTracking().Take(1).ToList();
            }
            catch
            {
                CreateAllTables(conn);
            }

            // Verify reservation payments & OTP tokens schema and ensure indexes/backfill
            try
            {
                _ = context.ReservationPayments.AsNoTracking().Take(1).ToList();
                _ = context.ReservationOtpTokens.AsNoTracking().Take(1).ToList();
            }
            catch
            {
                CreateAllTables(conn);
            }

            EnsureReservationSchema(conn);
        }
        catch { }
    }

    private static void CreateAllTables(DbConnection conn)
    {
        SafeExecuteSql(conn, @"
            CREATE TABLE IF NOT EXISTS `menu_items` (
                `menu_item_id` BIGINT NOT NULL AUTO_INCREMENT,
                `dish_name` VARCHAR(100) NOT NULL,
                `category` VARCHAR(100) NOT NULL,
                `price` DECIMAL(18,2) NOT NULL,
                `dietary_type` VARCHAR(20) NOT NULL DEFAULT 'Non-Veg',
                `spice_level` INT NOT NULL DEFAULT 0,
                `prep_time_minutes` INT NULL DEFAULT 15,
                `short_description` VARCHAR(500) NULL,
                `image_url` VARCHAR(255) NULL,
                `is_chefs_special` TINYINT(1) NOT NULL DEFAULT 0,
                `is_available` TINYINT(1) NOT NULL DEFAULT 1,
                `recipe_json` LONGTEXT NULL,
                `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                `deleted_at` DATETIME NULL,
                PRIMARY KEY (`menu_item_id`)
            ) ENGINE=InnoDB;");

        SafeExecuteSql(conn, @"
            CREATE TABLE IF NOT EXISTS `staff_persons` (
                `staff_id` BIGINT NOT NULL AUTO_INCREMENT,
                `full_name` VARCHAR(100) NOT NULL,
                `role_title` VARCHAR(50) NOT NULL,
                `phone` VARCHAR(20) NOT NULL,
                `shift` VARCHAR(50) NOT NULL,
                `is_active` TINYINT(1) NOT NULL DEFAULT 1,
                `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                `deleted_at` DATETIME NULL,
                PRIMARY KEY (`staff_id`)
            ) ENGINE=InnoDB;");

        SafeExecuteSql(conn, @"
            CREATE TABLE IF NOT EXISTS `restaurant_tables` (
                `table_id` BIGINT NOT NULL AUTO_INCREMENT,
                `table_name` VARCHAR(50) NOT NULL,
                `section_area` VARCHAR(50) NOT NULL DEFAULT 'Main Hall',
                `capacity_chairs` INT NOT NULL DEFAULT 4,
                `occupied_chairs` INT NOT NULL DEFAULT 0,
                `status` VARCHAR(20) NOT NULL DEFAULT 'VACANT',
                `assigned_server_id` BIGINT NULL,
                `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                `deleted_at` DATETIME NULL,
                PRIMARY KEY (`table_id`)
            ) ENGINE=InnoDB;");

        SafeExecuteSql(conn, @"
            CREATE TABLE IF NOT EXISTS `kot_orders` (
                `order_id` BIGINT NOT NULL AUTO_INCREMENT,
                `table_id` BIGINT NULL,
                `table_name` VARCHAR(50) NOT NULL,
                `section_area` VARCHAR(50) NOT NULL DEFAULT 'Main Hall',
                `server_name` VARCHAR(100) NOT NULL,
                `order_status` VARCHAR(30) NOT NULL DEFAULT 'PENDING',
                `order_received_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                `deleted_at` DATETIME NULL,
                PRIMARY KEY (`order_id`)
            ) ENGINE=InnoDB;");

        SafeExecuteSql(conn, @"
            CREATE TABLE IF NOT EXISTS `kot_order_items` (
                `order_item_id` BIGINT NOT NULL AUTO_INCREMENT,
                `order_id` BIGINT NOT NULL,
                `menu_item_id` BIGINT NULL,
                `dish_name` VARCHAR(100) NOT NULL,
                `quantity` INT NOT NULL DEFAULT 1,
                `item_status` VARCHAR(20) NOT NULL DEFAULT 'PENDING',
                `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (`order_item_id`)
            ) ENGINE=InnoDB;");

        SafeExecuteSql(conn, @"
            CREATE TABLE IF NOT EXISTS `restaurant_orders` (
                `order_id` BIGINT NOT NULL AUTO_INCREMENT,
                `order_number` VARCHAR(30) NOT NULL,
                `outlet_id` BIGINT NOT NULL DEFAULT 1,
                `order_type` VARCHAR(30) NOT NULL DEFAULT 'DineIn',
                `dining_table_id` BIGINT NULL,
                `booking_id` BIGINT NULL,
                `waiter_id` BIGINT NULL,
                `guests_count` INT NOT NULL DEFAULT 1,
                `order_status` VARCHAR(20) NOT NULL DEFAULT 'Active',
                `special_instructions` TEXT NULL,
                `is_active` TINYINT(1) NOT NULL DEFAULT 1,
                `is_deleted` TINYINT(1) NOT NULL DEFAULT 0,
                `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                `updated_at` DATETIME NULL,
                `created_by` BIGINT NULL,
                `updated_by` BIGINT NULL,
                PRIMARY KEY (`order_id`)
            ) ENGINE=InnoDB;");

        SafeExecuteSql(conn, @"
            CREATE TABLE IF NOT EXISTS `order_items` (
                `order_item_id` BIGINT NOT NULL AUTO_INCREMENT,
                `order_id` BIGINT NOT NULL,
                `kot_id` BIGINT NULL DEFAULT NULL,
                `menu_item_id` BIGINT NOT NULL DEFAULT 1,
                `variant_id` BIGINT NULL,
                `item_name` VARCHAR(150) NOT NULL,
                `unit_price` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
                `quantity` INT NOT NULL DEFAULT 1,
                `total_price` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
                `preparation_notes` TEXT NULL,
                `item_status` VARCHAR(30) NOT NULL DEFAULT 'Queued',
                `is_active` TINYINT(1) NOT NULL DEFAULT 1,
                `is_deleted` TINYINT(1) NOT NULL DEFAULT 0,
                `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                `updated_at` DATETIME NULL,
                `created_by` BIGINT NULL,
                `updated_by` BIGINT NULL,
                PRIMARY KEY (`order_item_id`)
            ) ENGINE=InnoDB;");

        SafeExecuteSql(conn, @"
            CREATE TABLE IF NOT EXISTS `invoices` (
                `invoice_id` BIGINT NOT NULL AUTO_INCREMENT,
                `order_id` BIGINT NOT NULL,
                `order_number` VARCHAR(50) NULL,
                `branch_id` BIGINT NULL DEFAULT 1,
                `order_type` VARCHAR(50) NULL DEFAULT 'DineIn',
                `customer_name` VARCHAR(150) NULL,
                `customer_phone` VARCHAR(20) NULL,
                `invoice_number` VARCHAR(50) NOT NULL,
                `subtotal` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
                `taxable_amount` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
                `gst_percent` DECIMAL(5,2) NOT NULL DEFAULT 5.00,
                `cgst_amount` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
                `sgst_amount` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
                `tax_amount` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
                `discount_amount` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
                `service_charge_percent` DECIMAL(5,2) NOT NULL DEFAULT 0.00,
                `service_charge_amount` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
                `service_charge` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
                `rounding_adjustment` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
                `round_off` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
                `total_amount` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
                `paid_amount` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
                `amount_paid` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
                `payment_status` VARCHAR(30) NULL DEFAULT 'PAID',
                `status` VARCHAR(50) NOT NULL DEFAULT 'UNPAID',
                `invoice_date` DATETIME NULL DEFAULT CURRENT_TIMESTAMP,
                `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (`invoice_id`)
            ) ENGINE=InnoDB;");

        SafeExecuteSql(conn, @"
            CREATE TABLE IF NOT EXISTS `invoice_payments` (
                `payment_id` BIGINT NOT NULL AUTO_INCREMENT,
                `invoice_id` BIGINT NOT NULL,
                `amount` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
                `amount_paid` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
                `payment_mode` VARCHAR(30) NOT NULL DEFAULT 'CASH',
                `payment_method` VARCHAR(20) NULL DEFAULT 'CASH',
                `transaction_reference` VARCHAR(100) NULL,
                `txn_reference` VARCHAR(100) NULL,
                `payment_status` VARCHAR(20) NULL DEFAULT 'SUCCESS',
                `gateway_provider` VARCHAR(40) NULL,
                `gateway_order_id` VARCHAR(100) NULL,
                `gateway_payment_id` VARCHAR(100) NULL,
                `gateway_signature` VARCHAR(255) NULL,
                `failure_reason` VARCHAR(255) NULL,
                `idempotency_key` VARCHAR(100) NULL,
                `paid_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (`payment_id`)
            ) ENGINE=InnoDB;");

        SafeExecuteSql(conn, @"
            CREATE TABLE IF NOT EXISTS `customers` (
                `customer_id` BIGINT NOT NULL AUTO_INCREMENT,
                `full_name` VARCHAR(120) NOT NULL,
                `phone` VARCHAR(20) NOT NULL,
                `email` VARCHAR(120) NULL,
                `password_hash` VARCHAR(255) NULL,
                `role` VARCHAR(30) NOT NULL DEFAULT 'Customer',
                `is_active` TINYINT(1) NOT NULL DEFAULT 1,
                `is_verified` TINYINT(1) NOT NULL DEFAULT 0,
                `verified_at` DATETIME NULL,
                `last_login` DATETIME NULL,
                `registered_branch_id` BIGINT UNSIGNED NULL,
                `loyalty_points` INT NOT NULL DEFAULT 0,
                `failed_login_attempts` INT NOT NULL DEFAULT 0,
                `lockout_until` DATETIME NULL,
                `token_version` INT NOT NULL DEFAULT 1,
                `deleted_at` DATETIME NULL,
                `branch_id` BIGINT NULL,
                `outlet_id` BIGINT NULL DEFAULT 1,
                `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (`customer_id`),
                KEY `idx_customers_email` (`email`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;");

        SafeExecuteSql(conn, @"
            CREATE TABLE IF NOT EXISTS `customer_otp_tokens` (
                `otp_id` BIGINT NOT NULL AUTO_INCREMENT,
                `customer_id` BIGINT NOT NULL,
                `purpose` VARCHAR(40) NOT NULL DEFAULT 'ACCOUNT_VERIFY',
                `channel` VARCHAR(30) NOT NULL DEFAULT 'EMAIL_AND_PHONE',
                `target_identifier` VARCHAR(150) NOT NULL,
                `otp_hash` VARCHAR(255) NOT NULL,
                `reset_token_hash` VARCHAR(128) NULL,
                `expires_at` DATETIME NOT NULL,
                `verified_at` DATETIME NULL,
                `used_at` DATETIME NULL,
                `invalidated_at` DATETIME NULL,
                `attempts` INT NOT NULL DEFAULT 0,
                `max_attempts` INT NOT NULL DEFAULT 5,
                `ip_address` VARCHAR(64) NULL,
                `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (`otp_id`),
                KEY `idx_cust_otp_lookup` (`customer_id`, `purpose`, `created_at`),
                KEY `idx_cust_otp_reset_hash` (`reset_token_hash`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;");

        SafeExecuteSql(conn, @"
            CREATE TABLE IF NOT EXISTS `customer_refresh_tokens` (
                `refresh_token_id` BIGINT NOT NULL AUTO_INCREMENT,
                `customer_id` BIGINT NOT NULL,
                `token_hash` VARCHAR(128) NOT NULL,
                `family_id` VARCHAR(64) NOT NULL,
                `remember_me` TINYINT(1) NOT NULL DEFAULT 0,
                `expires_at` DATETIME NOT NULL,
                `revoked_at` DATETIME NULL,
                `revoked_reason` VARCHAR(100) NULL,
                `replaced_by_token_hash` VARCHAR(128) NULL,
                `created_by_ip` VARCHAR(64) NULL,
                `revoked_by_ip` VARCHAR(64) NULL,
                `user_agent` VARCHAR(255) NULL,
                `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (`refresh_token_id`),
                UNIQUE KEY `uk_cust_rt_token_hash` (`token_hash`),
                KEY `idx_cust_rt_customer` (`customer_id`, `revoked_at`, `expires_at`),
                KEY `idx_cust_rt_family` (`family_id`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;");

        SafeExecuteSql(conn, @"
            CREATE TABLE IF NOT EXISTS `reservations` (
                `reservation_id` BIGINT NOT NULL AUTO_INCREMENT,
                `reservation_number` VARCHAR(30) NULL,
                `branch_id` BIGINT NOT NULL DEFAULT 1,
                `outlet_id` BIGINT NULL DEFAULT 1,
                `customer_id` BIGINT NULL,
                `customer_name` VARCHAR(100) NULL,
                `phone` VARCHAR(20) NULL,
                `email` VARCHAR(120) NULL,
                `table_id` BIGINT NULL,
                `guests_count` INT NOT NULL DEFAULT 2,
                `seating_preference` VARCHAR(50) NULL,
                `reservation_date` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                `reservation_time` TIME NOT NULL DEFAULT '12:00:00',
                `slot_duration_minutes` INT NOT NULL DEFAULT 120,
                `reservation_amount` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
                `advance_amount` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
                `paid_amount` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
                `remaining_amount` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
                `payment_status` VARCHAR(30) NOT NULL DEFAULT 'UNPAID',
                `status` VARCHAR(40) NOT NULL DEFAULT 'PENDING_PAYMENT',
                `notes` VARCHAR(500) NULL,
                `idempotency_key` VARCHAR(100) NULL,
                `cancellation_reason` VARCHAR(255) NULL,
                `cancelled_at` DATETIME NULL,
                `cancelled_by` VARCHAR(100) NULL,
                `refund_amount` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
                `refund_status` VARCHAR(30) NOT NULL DEFAULT 'NONE',
                `refund_reference` VARCHAR(100) NULL,
                `confirmed_at` DATETIME NULL,
                `modified_at` DATETIME NULL,
                `created_by` BIGINT NULL,
                `updated_by` BIGINT NULL,
                `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (`reservation_id`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;");

        SafeExecuteSql(conn, @"
            CREATE TABLE IF NOT EXISTS `reservation_payments` (
                `payment_id` BIGINT NOT NULL AUTO_INCREMENT,
                `reservation_id` BIGINT NOT NULL,
                `customer_id` BIGINT NULL,
                `payment_type` VARCHAR(20) NOT NULL DEFAULT 'ADVANCE',
                `amount` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
                `payment_method` VARCHAR(30) NOT NULL DEFAULT 'UPI',
                `payment_status` VARCHAR(30) NOT NULL DEFAULT 'pending',
                `gateway_provider` VARCHAR(40) NULL,
                `gateway_order_id` VARCHAR(100) NULL,
                `gateway_payment_id` VARCHAR(100) NULL,
                `gateway_signature` VARCHAR(255) NULL,
                `transaction_reference` VARCHAR(100) NULL,
                `refund_reference` VARCHAR(100) NULL,
                `idempotency_key` VARCHAR(100) NULL,
                `failure_reason` VARCHAR(255) NULL,
                `paid_at` DATETIME NULL,
                `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                PRIMARY KEY (`payment_id`),
                KEY `idx_res_pay_reservation` (`reservation_id`),
                KEY `idx_res_pay_idempotency` (`idempotency_key`),
                KEY `idx_res_pay_gateway_pid` (`gateway_payment_id`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;");

        SafeExecuteSql(conn, @"
            CREATE TABLE IF NOT EXISTS `reservation_otp_tokens` (
                `otp_id` BIGINT NOT NULL AUTO_INCREMENT,
                `phone` VARCHAR(20) NOT NULL,
                `otp_hash` VARCHAR(255) NOT NULL,
                `expires_at` DATETIME NOT NULL,
                `verified_at` DATETIME NULL,
                `attempts` INT NOT NULL DEFAULT 0,
                `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (`otp_id`),
                KEY `idx_res_otp_phone` (`phone`, `created_at`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;");

        SafeExecuteSql(conn, @"
            CREATE TABLE IF NOT EXISTS `ingredients` (
                `ingredient_id` BIGINT NOT NULL AUTO_INCREMENT,
                `name` VARCHAR(100) NOT NULL,
                `unit` VARCHAR(20) NOT NULL DEFAULT 'KG',
                `current_stock` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
                `minimum_threshold` DECIMAL(18,2) NOT NULL DEFAULT 5.00,
                `unit_cost` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
                `category` VARCHAR(100) NOT NULL DEFAULT 'General',
                `subcategory` VARCHAR(100) NULL DEFAULT '',
                `supplier` VARCHAR(150) NOT NULL DEFAULT 'Local Supplier',
                `mrp` DECIMAL(18,2) NULL DEFAULT 0.00,
                `ingredient_code` VARCHAR(30) NULL,
                `is_active` TINYINT(1) NOT NULL DEFAULT 1,
                `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (`ingredient_id`)
            ) ENGINE=InnoDB;");

        SafeExecuteSql(conn, @"
            CREATE TABLE IF NOT EXISTS `suppliers` (
                `supplier_id` BIGINT NOT NULL AUTO_INCREMENT,
                `supplier_name` VARCHAR(100) NOT NULL,
                `phone` VARCHAR(20) NOT NULL,
                `email` VARCHAR(100) NULL,
                `address` VARCHAR(255) NULL,
                `is_active` TINYINT(1) NOT NULL DEFAULT 1,
                `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (`supplier_id`)
            ) ENGINE=InnoDB;");

        SafeExecuteSql(conn, @"
            CREATE TABLE IF NOT EXISTS `purchase_orders` (
                `po_id` BIGINT NOT NULL AUTO_INCREMENT,
                `supplier_id` BIGINT NOT NULL,
                `po_number` VARCHAR(50) NOT NULL,
                `total_amount` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
                `status` VARCHAR(20) NOT NULL DEFAULT 'PENDING',
                `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (`po_id`)
            ) ENGINE=InnoDB;");

        SafeExecuteSql(conn, @"
            CREATE TABLE IF NOT EXISTS `attendances` (
                `attendance_id` BIGINT NOT NULL AUTO_INCREMENT,
                `staff_id` BIGINT NOT NULL,
                `branch_id` BIGINT NULL,
                `check_in` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                `check_out` DATETIME NULL,
                `break_start` DATETIME NULL,
                `break_end` DATETIME NULL,
                `break_minutes` INT NOT NULL DEFAULT 0,
                `net_minutes` INT NOT NULL DEFAULT 0,
                `overtime_minutes` INT NOT NULL DEFAULT 0,
                `status` VARCHAR(20) NOT NULL DEFAULT 'PRESENT',
                `shift` VARCHAR(50) NULL,
                `edited_by_user_id` BIGINT NULL,
                `edited_at` DATETIME NULL,
                `edit_reason` VARCHAR(300) NULL,
                PRIMARY KEY (`attendance_id`),
                KEY `idx_attendances_branch_checkin` (`branch_id`, `check_in`)
            ) ENGINE=InnoDB;");

        SafeExecuteSql(conn, @"
            CREATE TABLE IF NOT EXISTS `promotions` (
                `promotion_id` BIGINT NOT NULL AUTO_INCREMENT,
                `code` VARCHAR(50) NOT NULL,
                `discount_percentage` DECIMAL(5,2) NOT NULL DEFAULT 0.00,
                `flat_discount` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
                `valid_until` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                `is_active` TINYINT(1) NOT NULL DEFAULT 1,
                PRIMARY KEY (`promotion_id`)
            ) ENGINE=InnoDB;");

        SafeExecuteSql(conn, @"
            CREATE TABLE IF NOT EXISTS `delivery_orders` (
                `delivery_id` BIGINT NOT NULL AUTO_INCREMENT,
                `order_id` BIGINT NOT NULL,
                `customer_name` VARCHAR(100) NOT NULL,
                `phone` VARCHAR(20) NOT NULL,
                `delivery_address` VARCHAR(255) NOT NULL,
                `delivery_status` VARCHAR(20) NOT NULL DEFAULT 'DISPATCHED',
                `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (`delivery_id`)
            ) ENGINE=InnoDB;");

        SafeExecuteSql(conn, @"
            CREATE TABLE IF NOT EXISTS `menu_categories` (
                `id` CHAR(36) NOT NULL,
                `name` VARCHAR(100) NOT NULL,
                `display_order` INT NOT NULL DEFAULT 0,
                PRIMARY KEY (`id`)
            ) ENGINE=InnoDB;");

        SafeExecuteSql(conn, @"
            CREATE TABLE IF NOT EXISTS `staff` (
                `id` BIGINT NOT NULL AUTO_INCREMENT,
                `name` VARCHAR(100) NOT NULL,
                `role` VARCHAR(50) NOT NULL DEFAULT 'Waiter',
                `phone` VARCHAR(20) NOT NULL DEFAULT '',
                `shift` VARCHAR(50) NOT NULL DEFAULT 'Morning',
                `status` VARCHAR(20) NOT NULL DEFAULT 'active',
                PRIMARY KEY (`id`)
            ) ENGINE=InnoDB;");

        SafeExecuteSql(conn, @"
            CREATE TABLE IF NOT EXISTS `dining_sections` (
                `section_id` BIGINT NOT NULL AUTO_INCREMENT,
                `outlet_id` BIGINT NOT NULL DEFAULT 1,
                `section_name` VARCHAR(100) NOT NULL,
                `is_active` TINYINT(1) NOT NULL DEFAULT 1,
                `is_deleted` TINYINT(1) NOT NULL DEFAULT 0,
                `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                `updated_at` DATETIME NULL,
                `created_by` BIGINT NULL,
                `updated_by` BIGINT NULL,
                PRIMARY KEY (`section_id`)
            ) ENGINE=InnoDB;");

        SafeExecuteSql(conn, @"
            CREATE TABLE IF NOT EXISTS `dining_tables` (
                `dining_table_id` BIGINT NOT NULL AUTO_INCREMENT,
                `section_id` BIGINT NOT NULL DEFAULT 1,
                `table_number` VARCHAR(50) NOT NULL,
                `seating_capacity` INT NOT NULL DEFAULT 4,
                `status` VARCHAR(20) NOT NULL DEFAULT 'Vacant',
                `assigned_waiter_id` BIGINT NULL,
                `is_active` TINYINT(1) NOT NULL DEFAULT 1,
                `is_deleted` TINYINT(1) NOT NULL DEFAULT 0,
                `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                `updated_at` DATETIME NULL,
                `created_by` BIGINT NULL,
                `updated_by` BIGINT NULL,
                PRIMARY KEY (`dining_table_id`)
            ) ENGINE=InnoDB;");

        SafeExecuteSql(conn, @"
            CREATE TABLE IF NOT EXISTS `kitchen_stations` (
                `station_id` BIGINT NOT NULL AUTO_INCREMENT,
                `outlet_id` BIGINT NOT NULL DEFAULT 1,
                `station_name` VARCHAR(100) NOT NULL,
                `printer_ip` VARCHAR(50) NULL,
                `is_active` TINYINT(1) NOT NULL DEFAULT 1,
                `is_deleted` TINYINT(1) NOT NULL DEFAULT 0,
                `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                `updated_at` DATETIME NULL,
                `created_by` BIGINT NULL,
                `updated_by` BIGINT NULL,
                PRIMARY KEY (`station_id`)
            ) ENGINE=InnoDB;");

        SafeExecuteSql(conn, @"
            CREATE TABLE IF NOT EXISTS `kitchen_order_tickets` (
                `kot_id` BIGINT NOT NULL AUTO_INCREMENT,
                `kot_number` VARCHAR(30) NOT NULL,
                `order_id` BIGINT NOT NULL,
                `station_id` BIGINT NOT NULL,
                `batch_number` INT NOT NULL DEFAULT 1,
                `status` VARCHAR(50) NOT NULL DEFAULT 'Queued',
                `prepared_by_chef_id` BIGINT NULL,
                `printed_at` DATETIME NULL,
                `completed_at` DATETIME NULL,
                `cooking_started_at` DATETIME NULL,
                `is_active` TINYINT(1) NOT NULL DEFAULT 1,
                `is_deleted` TINYINT(1) NOT NULL DEFAULT 0,
                `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                `updated_at` DATETIME NULL,
                `created_by` BIGINT NULL,
                `updated_by` BIGINT NULL,
                PRIMARY KEY (`kot_id`)
            ) ENGINE=InnoDB;");

        SafeExecuteSql(conn, @"
            CREATE TABLE IF NOT EXISTS `inventory_purchases` (
                `purchase_id` BIGINT NOT NULL AUTO_INCREMENT,
                `ingredient_id` BIGINT NOT NULL,
                `item_name` VARCHAR(150) NOT NULL,
                `department` VARCHAR(50) NOT NULL DEFAULT 'Bar',
                `supplier` VARCHAR(150) NOT NULL DEFAULT 'Local Supplier',
                `quantity` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
                `unit_cost` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
                `total_amount` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
                `note` VARCHAR(255) NULL,
                `purchase_date` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                `branch_id` BIGINT NULL,
                `outlet_id` BIGINT NULL DEFAULT 1,
                `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                `created_by` BIGINT NULL,
                `updated_by` BIGINT NULL,
                PRIMARY KEY (`purchase_id`),
                KEY `idx_inv_purchases_date` (`purchase_date`),
                KEY `idx_inv_purchases_dept` (`department`)
            ) ENGINE=InnoDB;");

        SafeExecuteSql(conn, @"
            CREATE TABLE IF NOT EXISTS `salary_payments` (
                `payment_id` BIGINT NOT NULL AUTO_INCREMENT,
                `staff_id` BIGINT NOT NULL,
                `staff_name` VARCHAR(100) NOT NULL,
                `role_title` VARCHAR(50) NOT NULL,
                `department` VARCHAR(50) NOT NULL DEFAULT 'Dining / Service',
                `amount` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
                `payment_date` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                `payment_month` VARCHAR(20) NOT NULL DEFAULT '',
                `payment_method` VARCHAR(50) NOT NULL DEFAULT 'BANK_TRANSFER',
                `transaction_reference` VARCHAR(100) NULL,
                `remarks` VARCHAR(255) NULL,
                `status` VARCHAR(30) NOT NULL DEFAULT 'COMPLETED',
                `branch_id` BIGINT NULL,
                `outlet_id` BIGINT NULL DEFAULT 1,
                `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                `created_by` BIGINT NULL,
                `updated_by` BIGINT NULL,
                PRIMARY KEY (`payment_id`),
                KEY `idx_salary_staff` (`staff_id`),
                KEY `idx_salary_date` (`payment_date`),
                KEY `idx_salary_dept` (`department`)
            ) ENGINE=InnoDB;");

        EnsureColumnExists(conn, "salary_payments", "role_title", "VARCHAR(50) NOT NULL DEFAULT ''");
        EnsureColumnExists(conn, "salary_payments", "department", "VARCHAR(50) NOT NULL DEFAULT 'Dining / Service'");
        EnsureColumnExists(conn, "salary_payments", "payment_date", "DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP");
        EnsureColumnExists(conn, "salary_payments", "payment_month", "VARCHAR(20) NOT NULL DEFAULT ''");
        EnsureColumnExists(conn, "salary_payments", "transaction_reference", "VARCHAR(100) NULL");
        EnsureColumnExists(conn, "salary_payments", "remarks", "VARCHAR(255) NULL");
        EnsureColumnExists(conn, "salary_payments", "status", "VARCHAR(30) NOT NULL DEFAULT 'COMPLETED'");
        EnsureColumnExists(conn, "salary_payments", "updated_at", "DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP");
        EnsureColumnExists(conn, "salary_payments", "created_by", "BIGINT NULL DEFAULT NULL");
        EnsureColumnExists(conn, "salary_payments", "paid_on", "DATE NULL");
        EnsureColumnExists(conn, "salary_payments", "salary_period", "CHAR(7) NOT NULL DEFAULT ''");
        EnsureColumnExists(conn, "salary_payments", "notes", "VARCHAR(255) NULL");
        SafeExecuteSql(conn, "ALTER TABLE `salary_payments` MODIFY COLUMN `staff_id` BIGINT NULL;");
        SafeExecuteSql(conn, "UPDATE `salary_payments` SET `payment_date` = `paid_on` WHERE `paid_on` IS NOT NULL;");
        SafeExecuteSql(conn, "UPDATE `salary_payments` SET `payment_month` = `salary_period` WHERE `salary_period` <> '';");
        SafeExecuteSql(conn, "UPDATE `salary_payments` SET `remarks` = `notes` WHERE `notes` IS NOT NULL;");

        SafeExecuteSql(conn, @"
            CREATE TABLE IF NOT EXISTS `inventory_transactions` (
                `txn_id` BIGINT NOT NULL AUTO_INCREMENT,
                `ingredient_id` BIGINT NOT NULL,
                `txn_type` VARCHAR(30) NOT NULL,
                `quantity` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
                `unit_cost` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
                `note` VARCHAR(255) NULL,
                `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (`txn_id`),
                KEY `idx_txn_ingredient` (`ingredient_id`)
            ) ENGINE=InnoDB;");

        // ============================================================
        // ============================================================
        // CA FINANCIAL ACCOUNTING & STATUTORY AUDIT TABLES
        // ============================================================
        SafeExecuteSql(conn, @"
            CREATE TABLE IF NOT EXISTS `audit_logs` (
                `log_id` BIGINT NOT NULL AUTO_INCREMENT,
                `user_id` BIGINT NULL,
                `username` VARCHAR(100) NULL DEFAULT 'System',
                `action` VARCHAR(100) NOT NULL,
                `table_name` VARCHAR(100) NOT NULL,
                `record_id` VARCHAR(100) NULL,
                `old_value` TEXT NULL,
                `new_value` TEXT NULL,
                `ip_address` VARCHAR(50) NULL,
                `severity` VARCHAR(20) NOT NULL DEFAULT 'INFO',
                `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (`log_id`),
                KEY `idx_audit_action` (`action`),
                KEY `idx_audit_created` (`created_at`)
            ) ENGINE=InnoDB;");

        SafeExecuteSql(conn, @"
            CREATE TABLE IF NOT EXISTS `daily_balances` (
                `id` BIGINT NOT NULL AUTO_INCREMENT,
                `balance_date` VARCHAR(20) NOT NULL UNIQUE,
                `opening_cash` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
                `opening_bank` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
                `opening_total` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
                `closing_cash` DECIMAL(18,2) NULL,
                `closing_bank` DECIMAL(18,2) NULL,
                `closing_total` DECIMAL(18,2) NULL,
                `expected_cash` DECIMAL(18,2) NULL,
                `cash_difference` DECIMAL(18,2) NULL,
                `is_closed` TINYINT(1) NOT NULL DEFAULT 0,
                `opened_by` VARCHAR(100) NULL,
                `closed_by` VARCHAR(100) NULL,
                `notes` TEXT NULL,
                `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                PRIMARY KEY (`id`),
                KEY `idx_balance_date` (`balance_date`)
            ) ENGINE=InnoDB;");

        SafeExecuteSql(conn, @"
            CREATE TABLE IF NOT EXISTS `journal_entries` (
                `id` BIGINT NOT NULL AUTO_INCREMENT,
                `voucher_number` VARCHAR(50) NOT NULL UNIQUE,
                `entry_date` VARCHAR(20) NOT NULL,
                `narration` TEXT NOT NULL,
                `total_debit` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
                `total_credit` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
                `lines_json` LONGTEXT NOT NULL,
                `created_by` VARCHAR(100) NULL,
                `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (`id`),
                KEY `idx_journal_date` (`entry_date`),
                KEY `idx_journal_voucher` (`voucher_number`)
            ) ENGINE=InnoDB;");

        SafeExecuteSql(conn, @"
            CREATE TABLE IF NOT EXISTS `chart_of_accounts` (
                `account_id` BIGINT NOT NULL AUTO_INCREMENT,
                `code` VARCHAR(50) NOT NULL,
                `account_code` VARCHAR(50) NULL,
                `account_name` VARCHAR(150) NOT NULL,
                `account_group` VARCHAR(50) NOT NULL DEFAULT 'Assets',
                `account_type` VARCHAR(80) NOT NULL DEFAULT 'Current Asset',
                `normal_balance` VARCHAR(20) NOT NULL DEFAULT 'Debit',
                `description` VARCHAR(500) NULL,
                `opening_balance` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
                `is_system_account` TINYINT(1) NOT NULL DEFAULT 0,
                `is_system` TINYINT(1) NOT NULL DEFAULT 0,
                `is_active` TINYINT(1) NOT NULL DEFAULT 1,
                `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                PRIMARY KEY (`account_id`),
                UNIQUE KEY `uk_coa_code` (`code`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;");

        SafeExecuteSql(conn, @"
            CREATE TABLE IF NOT EXISTS `journal_vouchers` (
                `voucher_id` BIGINT NOT NULL AUTO_INCREMENT,
                `voucher_number` VARCHAR(40) NOT NULL,
                `voucher_date` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                `voucher_type` VARCHAR(40) NOT NULL DEFAULT 'JV',
                `narration` VARCHAR(500) NOT NULL,
                `total_amount` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
                `created_by` VARCHAR(100) NULL DEFAULT 'admin',
                `status` VARCHAR(20) NOT NULL DEFAULT 'Posted',
                `void_reason` VARCHAR(255) NULL,
                `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (`voucher_id`),
                UNIQUE KEY `uk_jv_number` (`voucher_number`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;");

        SafeExecuteSql(conn, @"
            CREATE TABLE IF NOT EXISTS `journal_voucher_lines` (
                `line_id` BIGINT NOT NULL AUTO_INCREMENT,
                `voucher_id` BIGINT NOT NULL,
                `account_id` BIGINT NOT NULL,
                `account_code` VARCHAR(20) NOT NULL,
                `account_name` VARCHAR(150) NOT NULL,
                `description` VARCHAR(255) NULL,
                `debit_amount` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
                `credit_amount` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
                PRIMARY KEY (`line_id`),
                KEY `idx_jvl_voucher` (`voucher_id`),
                KEY `idx_jvl_account` (`account_id`),
                KEY `idx_jvl_code` (`account_code`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;");

        SafeExecuteSql(conn, @"
            CREATE TABLE IF NOT EXISTS `daily_cash_bank_registers` (
                `register_id` BIGINT NOT NULL AUTO_INCREMENT,
                `business_date` DATETIME NOT NULL,
                `opening_cash_float` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
                `opening_bank_balance` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
                `total_opening_balance` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
                `physical_cash_count` DECIMAL(18,2) NULL,
                `denominations_json` VARCHAR(1000) NULL,
                `cash_variance` DECIMAL(18,2) NULL,
                `shift_status` VARCHAR(20) NOT NULL DEFAULT 'Open',
                `shift_opened_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                `shift_closed_at` DATETIME NULL,
                `opened_by` VARCHAR(100) NULL DEFAULT 'admin',
                `closed_by` VARCHAR(100) NULL,
                `notes` VARCHAR(500) NULL,
                `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (`register_id`),
                UNIQUE KEY `uk_daily_reg_date` (`business_date`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;");

        // PIRNAV SaaS Multi-Tenant Tables (Phase 3.31A - Idempotent)
        SafeExecuteSql(conn, @"
            CREATE TABLE IF NOT EXISTS `organizations` (
                `organization_id` BIGINT NOT NULL AUTO_INCREMENT,
                `name` VARCHAR(160) NOT NULL,
                `slug` VARCHAR(120) NOT NULL,
                `gstin` VARCHAR(20) NULL,
                `owner_email` VARCHAR(150) NULL,
                `status` VARCHAR(30) NOT NULL DEFAULT 'Active',
                `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                `deleted_at` DATETIME(6) NULL,
                PRIMARY KEY (`organization_id`),
                UNIQUE KEY `ux_organizations_slug` (`slug`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;");

        SafeExecuteSql(conn, @"
            CREATE TABLE IF NOT EXISTS `restaurants` (
                `restaurant_id` BIGINT NOT NULL AUTO_INCREMENT,
                `organization_id` BIGINT NOT NULL,
                `name` VARCHAR(160) NOT NULL,
                `code` VARCHAR(60) NOT NULL,
                `brand_tagline` VARCHAR(200) NULL,
                `status` VARCHAR(30) NOT NULL DEFAULT 'Active',
                `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                `deleted_at` DATETIME(6) NULL,
                PRIMARY KEY (`restaurant_id`),
                UNIQUE KEY `ux_restaurants_code` (`code`),
                KEY `ix_restaurants_organization_id` (`organization_id`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;");

        SafeExecuteSql(conn, "ALTER TABLE `branches` ADD COLUMN `restaurant_id` BIGINT NULL;");

        SafeExecuteSql(conn, @"
            CREATE TABLE IF NOT EXISTS `user_workspace_access` (
                `user_workspace_access_id` BIGINT NOT NULL AUTO_INCREMENT,
                `user_id` BIGINT NOT NULL,
                `organization_id` BIGINT NOT NULL,
                `restaurant_id` BIGINT NOT NULL,
                `branch_id` BIGINT NULL,
                `scope_role` VARCHAR(50) NOT NULL DEFAULT 'Admin',
                `is_default` TINYINT(1) NOT NULL DEFAULT 0,
                `is_active` TINYINT(1) NOT NULL DEFAULT 1,
                `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                PRIMARY KEY (`user_workspace_access_id`),
                UNIQUE KEY `ux_user_workspace_scope` (`user_id`, `organization_id`, `restaurant_id`, `branch_id`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;");

        SafeExecuteSql(conn, @"
            CREATE TABLE IF NOT EXISTS `restaurant_registrations` (
                `restaurant_registration_id` BIGINT NOT NULL AUTO_INCREMENT,
                `organization_name` VARCHAR(160) NOT NULL,
                `restaurant_name` VARCHAR(160) NOT NULL,
                `branch_name` VARCHAR(160) NOT NULL,
                `owner_name` VARCHAR(120) NOT NULL,
                `email` VARCHAR(150) NOT NULL,
                `phone` VARCHAR(25) NOT NULL,
                `password_hash` VARCHAR(255) NOT NULL,
                `city` VARCHAR(100) NOT NULL,
                `address` VARCHAR(500) NOT NULL,
                `gstin` VARCHAR(20) NULL,
                `status` VARCHAR(32) NOT NULL DEFAULT 'PendingApproval',
                `rejection_reason` VARCHAR(500) NULL,
                `reviewed_by_user_id` BIGINT NULL,
                `reviewed_at` DATETIME(6) NULL,
                `provisioned_organization_id` BIGINT NULL,
                `provisioned_restaurant_id` BIGINT NULL,
                `provisioned_branch_id` BIGINT NULL,
                `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                PRIMARY KEY (`restaurant_registration_id`),
                KEY `ix_reg_email_status` (`email`, `status`),
                KEY `ix_reg_gstin` (`gstin`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;");

        SafeExecuteSql(conn, @"
            CREATE TABLE IF NOT EXISTS `demo_requests` (
                `demo_request_id` BIGINT NOT NULL AUTO_INCREMENT,
                `name` VARCHAR(120) NOT NULL,
                `restaurant_or_org` VARCHAR(160) NOT NULL,
                `email` VARCHAR(150) NOT NULL,
                `phone` VARCHAR(25) NOT NULL,
                `branch_count` INT NOT NULL DEFAULT 1,
                `message` VARCHAR(1000) NULL,
                `status` VARCHAR(30) NOT NULL DEFAULT 'New',
                `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                PRIMARY KEY (`demo_request_id`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;");

        SafeExecuteSql(conn, @"
            CREATE TABLE IF NOT EXISTS `tenant_subscriptions` (
                `tenant_subscription_id` BIGINT NOT NULL AUTO_INCREMENT,
                `organization_id` BIGINT NOT NULL,
                `plan_key` VARCHAR(60) NOT NULL DEFAULT 'single-outlet',
                `plan_name` VARCHAR(100) NOT NULL DEFAULT 'Single Outlet',
                `status` VARCHAR(30) NOT NULL DEFAULT 'Trial',
                `trial_status` VARCHAR(40) NOT NULL DEFAULT 'ActiveTrial',
                `branch_limit` INT NOT NULL DEFAULT 1,
                `user_limit` INT NOT NULL DEFAULT 15,
                `enabled_modules_json` TEXT NULL,
                `monthly_price_inr` DECIMAL(12,2) NOT NULL DEFAULT 2499.00,
                `current_period_start` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                `current_period_end` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                PRIMARY KEY (`tenant_subscription_id`),
                KEY `ix_tsub_org_status` (`organization_id`, `status`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;");

        SafeExecuteSql(conn, @"
            CREATE TABLE IF NOT EXISTS `role_permissions` (
                `role_permission_id` BIGINT NOT NULL AUTO_INCREMENT,
                `role_id` BIGINT NOT NULL,
                `role_key` VARCHAR(60) NOT NULL,
                `permission_key` VARCHAR(80) NOT NULL,
                `is_granted` TINYINT(1) NOT NULL DEFAULT 1,
                `updated_by_user_id` BIGINT NULL,
                `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                PRIMARY KEY (`role_permission_id`),
                UNIQUE KEY `ux_role_permission` (`role_id`, `permission_key`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;");

        SafeExecuteSql(conn, @"
            CREATE TABLE IF NOT EXISTS `platform_settings` (
                `platform_setting_id` BIGINT NOT NULL AUTO_INCREMENT,
                `setting_key` VARCHAR(100) NOT NULL,
                `platform_name` VARCHAR(120) NOT NULL DEFAULT 'PIRNAV',
                `require_manual_approval` TINYINT(1) NOT NULL DEFAULT 1,
                `default_currency` VARCHAR(10) NOT NULL DEFAULT 'INR',
                `default_tax_rate` DECIMAL(5,2) NOT NULL DEFAULT 5.00,
                `notify_on_registration` TINYINT(1) NOT NULL DEFAULT 1,
                `settings_json` TEXT NULL,
                `updated_by_user_id` BIGINT NULL,
                `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                PRIMARY KEY (`platform_setting_id`),
                UNIQUE KEY `ux_platform_settings_key` (`setting_key`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;");

        // ============================================================
        // ALTER TABLE COLUMN SAFEGUARDS (For Pre-existing Databases)
        // ============================================================
        string[] alterSqls = new[]
        {
            "ALTER TABLE `suppliers` ADD COLUMN `branch_id` BIGINT NULL DEFAULT NULL;",
            "ALTER TABLE `suppliers` MODIFY COLUMN `branch_id` BIGINT NULL DEFAULT NULL;",
            "ALTER TABLE `suppliers` ADD COLUMN `outlet_id` BIGINT NULL DEFAULT 1;",
            "ALTER TABLE `suppliers` MODIFY COLUMN `outlet_id` BIGINT NULL DEFAULT 1;",
            "ALTER TABLE `suppliers` ADD COLUMN `created_by` BIGINT NULL DEFAULT NULL;",
            "ALTER TABLE `suppliers` MODIFY COLUMN `created_by` BIGINT NULL DEFAULT NULL;",
            "ALTER TABLE `suppliers` ADD COLUMN `updated_by` BIGINT NULL DEFAULT NULL;",
            "ALTER TABLE `suppliers` MODIFY COLUMN `updated_by` BIGINT NULL DEFAULT NULL;",

            "ALTER TABLE `customers` ADD COLUMN `branch_id` BIGINT NULL DEFAULT NULL;",
            "ALTER TABLE `customers` MODIFY COLUMN `branch_id` BIGINT NULL DEFAULT NULL;",
            "ALTER TABLE `reservations` ADD COLUMN `branch_id` BIGINT NULL DEFAULT NULL;",
            "ALTER TABLE `reservations` MODIFY COLUMN `branch_id` BIGINT NULL DEFAULT NULL;",
            "ALTER TABLE `ingredients` ADD COLUMN `branch_id` BIGINT NULL DEFAULT NULL;",
            "ALTER TABLE `ingredients` MODIFY COLUMN `branch_id` BIGINT NULL DEFAULT NULL;",
            "ALTER TABLE `purchase_orders` ADD COLUMN `branch_id` BIGINT NULL DEFAULT NULL;",
            "ALTER TABLE `purchase_orders` MODIFY COLUMN `branch_id` BIGINT NULL DEFAULT NULL;",
            "ALTER TABLE `attendances` ADD COLUMN `branch_id` BIGINT NULL DEFAULT NULL;",
            "ALTER TABLE `attendances` MODIFY COLUMN `branch_id` BIGINT NULL DEFAULT NULL;",
            "ALTER TABLE `promotions` ADD COLUMN `branch_id` BIGINT NULL DEFAULT NULL;",
            "ALTER TABLE `promotions` MODIFY COLUMN `branch_id` BIGINT NULL DEFAULT NULL;",
            "ALTER TABLE `delivery_orders` ADD COLUMN `branch_id` BIGINT NULL DEFAULT NULL;",
            "ALTER TABLE `delivery_orders` MODIFY COLUMN `branch_id` BIGINT NULL DEFAULT NULL;",

            "ALTER TABLE `menu_categories` ADD COLUMN `name` VARCHAR(100) NOT NULL DEFAULT '';",
            "ALTER TABLE `menu_categories` ADD COLUMN `display_order` INT NOT NULL DEFAULT 0;",
            "ALTER TABLE `staff` ADD COLUMN `name` VARCHAR(100) NOT NULL DEFAULT '';",
            "ALTER TABLE `staff` ADD COLUMN `role` VARCHAR(50) NOT NULL DEFAULT 'Waiter';",
            "ALTER TABLE `staff` ADD COLUMN `phone` VARCHAR(20) NOT NULL DEFAULT '';",
            "ALTER TABLE `staff` ADD COLUMN `shift` VARCHAR(50) NOT NULL DEFAULT 'Morning';",
            "ALTER TABLE `staff` ADD COLUMN `status` VARCHAR(20) NOT NULL DEFAULT 'active';",

            "ALTER TABLE `invoices` ADD COLUMN `order_id` BIGINT NOT NULL DEFAULT 0;",
            "ALTER TABLE `invoices` ADD COLUMN `invoice_number` VARCHAR(50) NOT NULL DEFAULT '';",
            "ALTER TABLE `invoices` ADD COLUMN `subtotal` DECIMAL(18,2) NOT NULL DEFAULT 0.00;",
            "ALTER TABLE `invoices` ADD COLUMN `tax_amount` DECIMAL(18,2) NOT NULL DEFAULT 0.00;",
            "ALTER TABLE `invoices` ADD COLUMN `discount_amount` DECIMAL(18,2) NOT NULL DEFAULT 0.00;",
            "ALTER TABLE `invoices` ADD COLUMN `total_amount` DECIMAL(18,2) NOT NULL DEFAULT 0.00;",
            "ALTER TABLE `invoices` ADD COLUMN `paid_amount` DECIMAL(18,2) NOT NULL DEFAULT 0.00;",
            "ALTER TABLE `invoices` ADD COLUMN `status` VARCHAR(20) NOT NULL DEFAULT 'UNPAID';",
            "ALTER TABLE `invoices` ADD COLUMN `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP;",
            "ALTER TABLE `invoices` ADD COLUMN `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP;",

            "ALTER TABLE `invoice_payments` ADD COLUMN `invoice_id` BIGINT NOT NULL DEFAULT 0;",
            "ALTER TABLE `invoice_payments` ADD COLUMN `amount` DECIMAL(18,2) NOT NULL DEFAULT 0.00;",
            "ALTER TABLE `invoice_payments` ADD COLUMN `payment_mode` VARCHAR(30) NOT NULL DEFAULT 'CASH';",
            "ALTER TABLE `invoice_payments` ADD COLUMN `transaction_reference` VARCHAR(100) NULL;",
            "ALTER TABLE `invoice_payments` ADD COLUMN `paid_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP;",

            "ALTER TABLE `customers` ADD COLUMN `full_name` VARCHAR(100) NOT NULL DEFAULT '';",
            "ALTER TABLE `customers` ADD COLUMN `phone` VARCHAR(20) NOT NULL DEFAULT '';",
            "ALTER TABLE `customers` ADD COLUMN `email` VARCHAR(100) NULL;",
            "ALTER TABLE `customers` ADD COLUMN `loyalty_points` INT NOT NULL DEFAULT 0;",
            "ALTER TABLE `customers` ADD COLUMN `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP;",
            "ALTER TABLE `customers` ADD COLUMN `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP;",

            "ALTER TABLE `reservations` ADD COLUMN `customer_id` BIGINT NULL;",
            "ALTER TABLE `reservations` ADD COLUMN `customer_name` VARCHAR(100) NOT NULL DEFAULT '';",
            "ALTER TABLE `reservations` ADD COLUMN `phone` VARCHAR(20) NOT NULL DEFAULT '';",
            "ALTER TABLE `reservations` ADD COLUMN `table_id` BIGINT NULL;",
            "ALTER TABLE `reservations` ADD COLUMN `guests_count` INT NOT NULL DEFAULT 2;",
            "ALTER TABLE `reservations` ADD COLUMN `reservation_time` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP;",
            "ALTER TABLE `reservations` ADD COLUMN `status` VARCHAR(20) NOT NULL DEFAULT 'PENDING';",
            "ALTER TABLE `reservations` ADD COLUMN `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP;",

            "ALTER TABLE `invoices` ADD COLUMN `taxable_amount` DECIMAL(18,2) NOT NULL DEFAULT 0.00;",
            "ALTER TABLE `invoices` ADD COLUMN `amount_paid` DECIMAL(18,2) NOT NULL DEFAULT 0.00;",
            "ALTER TABLE `invoices` ADD COLUMN `paid_amount` DECIMAL(18,2) NOT NULL DEFAULT 0.00;",
            "ALTER TABLE `invoices` ADD COLUMN `subtotal` DECIMAL(18,2) NOT NULL DEFAULT 0.00;",
            "ALTER TABLE `invoices` ADD COLUMN `tax_amount` DECIMAL(18,2) NOT NULL DEFAULT 0.00;",
            "ALTER TABLE `invoices` ADD COLUMN `discount_amount` DECIMAL(18,2) NOT NULL DEFAULT 0.00;",
            "ALTER TABLE `invoices` ADD COLUMN `total_amount` DECIMAL(18,2) NOT NULL DEFAULT 0.00;",
            "ALTER TABLE `invoices` ADD COLUMN `status` VARCHAR(20) NOT NULL DEFAULT 'UNPAID';",

            "ALTER TABLE `invoice_payments` ADD COLUMN `payment_mode` VARCHAR(30) NOT NULL DEFAULT 'CASH';",
            "ALTER TABLE `invoice_payments` ADD COLUMN `transaction_reference` VARCHAR(100) NULL;",

            "ALTER TABLE `kot_order_items` MODIFY COLUMN `item_status` VARCHAR(50) NOT NULL DEFAULT 'PENDING';",
            "ALTER TABLE `order_items` MODIFY COLUMN `kot_status` VARCHAR(50) NOT NULL DEFAULT 'Queued';",
            "ALTER TABLE `kot_orders` MODIFY COLUMN `status` VARCHAR(50) NOT NULL DEFAULT 'PENDING';",
            "ALTER TABLE `kitchen_order_tickets` MODIFY COLUMN `status` VARCHAR(50) NOT NULL DEFAULT 'Queued';",

            "ALTER TABLE `ingredients` ADD COLUMN `name` VARCHAR(100) NOT NULL DEFAULT '';",
            "ALTER TABLE `ingredients` ADD COLUMN `unit` VARCHAR(20) NOT NULL DEFAULT 'KG';",
            "ALTER TABLE `ingredients` ADD COLUMN `current_stock` DECIMAL(18,2) NOT NULL DEFAULT 0.00;",
            "ALTER TABLE `ingredients` ADD COLUMN `minimum_threshold` DECIMAL(18,2) NOT NULL DEFAULT 5.00;",
            "ALTER TABLE `ingredients` ADD COLUMN `unit_cost` DECIMAL(18,2) NOT NULL DEFAULT 0.00;",
            "ALTER TABLE `ingredients` ADD COLUMN `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP;",

            "ALTER TABLE `suppliers` ADD COLUMN `supplier_name` VARCHAR(100) NOT NULL DEFAULT '';",
            "ALTER TABLE `suppliers` ADD COLUMN `phone` VARCHAR(20) NOT NULL DEFAULT '';",
            "ALTER TABLE `suppliers` ADD COLUMN `email` VARCHAR(100) NULL;",
            "ALTER TABLE `suppliers` ADD COLUMN `address` VARCHAR(255) NULL;",
            "ALTER TABLE `suppliers` ADD COLUMN `is_active` TINYINT(1) NOT NULL DEFAULT 1;",
            "ALTER TABLE `suppliers` ADD COLUMN `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP;",

            "ALTER TABLE `purchase_orders` ADD COLUMN `supplier_id` BIGINT NOT NULL DEFAULT 0;",
            "ALTER TABLE `purchase_orders` ADD COLUMN `po_number` VARCHAR(50) NOT NULL DEFAULT '';",
            "ALTER TABLE `purchase_orders` ADD COLUMN `total_amount` DECIMAL(18,2) NOT NULL DEFAULT 0.00;",
            "ALTER TABLE `purchase_orders` ADD COLUMN `status` VARCHAR(50) NOT NULL DEFAULT 'PENDING';",
            "ALTER TABLE `purchase_orders` MODIFY COLUMN `status` VARCHAR(50) NOT NULL DEFAULT 'PENDING';",
            "ALTER TABLE `purchase_orders` ADD COLUMN `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP;",
            "ALTER TABLE `purchase_orders` ADD COLUMN `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP;",
            "ALTER TABLE `purchase_orders` ADD COLUMN `po_date` DATETIME NULL DEFAULT CURRENT_TIMESTAMP;",
            "ALTER TABLE `purchase_orders` MODIFY COLUMN `po_date` DATETIME NULL DEFAULT CURRENT_TIMESTAMP;",
            "ALTER TABLE `purchase_orders` ADD COLUMN `order_date` DATETIME NULL DEFAULT CURRENT_TIMESTAMP;",
            "ALTER TABLE `purchase_orders` MODIFY COLUMN `order_date` DATETIME NULL DEFAULT CURRENT_TIMESTAMP;",

            "ALTER TABLE `reservations` ADD COLUMN `reservation_date` DATETIME NULL DEFAULT CURRENT_TIMESTAMP;",
            "ALTER TABLE `reservations` MODIFY COLUMN `reservation_date` DATETIME NULL DEFAULT CURRENT_TIMESTAMP;",
            "ALTER TABLE `reservations` MODIFY COLUMN `status` VARCHAR(50) NOT NULL DEFAULT 'PENDING';",

            "ALTER TABLE `attendances` ADD COLUMN `attendance_date` DATETIME NULL DEFAULT CURRENT_TIMESTAMP;",
            "ALTER TABLE `attendances` MODIFY COLUMN `attendance_date` DATETIME NULL DEFAULT CURRENT_TIMESTAMP;",
            "ALTER TABLE `attendances` MODIFY COLUMN `status` VARCHAR(50) NOT NULL DEFAULT 'PRESENT';",

            "ALTER TABLE `invoices` ADD COLUMN `invoice_date` DATETIME NULL DEFAULT CURRENT_TIMESTAMP;",
            "ALTER TABLE `invoices` MODIFY COLUMN `invoice_date` DATETIME NULL DEFAULT CURRENT_TIMESTAMP;",
            "ALTER TABLE `invoices` MODIFY COLUMN `status` VARCHAR(50) NOT NULL DEFAULT 'UNPAID';",

            "ALTER TABLE `delivery_orders` ADD COLUMN `delivery_date` DATETIME NULL DEFAULT CURRENT_TIMESTAMP;",
            "ALTER TABLE `delivery_orders` MODIFY COLUMN `delivery_date` DATETIME NULL DEFAULT CURRENT_TIMESTAMP;",
            "ALTER TABLE `delivery_orders` MODIFY COLUMN `delivery_status` VARCHAR(50) NOT NULL DEFAULT 'DISPATCHED';",

            "ALTER TABLE `attendances` ADD COLUMN `staff_id` BIGINT NOT NULL DEFAULT 0;",
            "ALTER TABLE `attendances` ADD COLUMN `branch_id` BIGINT NULL;",
            "ALTER TABLE `attendances` ADD COLUMN `check_in` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP;",
            "ALTER TABLE `attendances` ADD COLUMN `check_out` DATETIME NULL;",
            "ALTER TABLE `attendances` ADD COLUMN `break_start` DATETIME NULL;",
            "ALTER TABLE `attendances` ADD COLUMN `break_end` DATETIME NULL;",
            "ALTER TABLE `attendances` ADD COLUMN `break_minutes` INT NOT NULL DEFAULT 0;",
            "ALTER TABLE `attendances` ADD COLUMN `net_minutes` INT NOT NULL DEFAULT 0;",
            "ALTER TABLE `attendances` ADD COLUMN `overtime_minutes` INT NOT NULL DEFAULT 0;",
            "ALTER TABLE `attendances` ADD COLUMN `status` VARCHAR(20) NOT NULL DEFAULT 'PRESENT';",
            "ALTER TABLE `attendances` ADD COLUMN `shift` VARCHAR(50) NULL;",
            "ALTER TABLE `attendances` ADD COLUMN `edited_by_user_id` BIGINT NULL;",
            "ALTER TABLE `attendances` ADD COLUMN `edited_at` DATETIME NULL;",
            "ALTER TABLE `attendances` ADD COLUMN `edit_reason` VARCHAR(300) NULL;",

            "ALTER TABLE `promotions` ADD COLUMN `code` VARCHAR(50) NOT NULL DEFAULT '';",
            "ALTER TABLE `promotions` ADD COLUMN `discount_percentage` DECIMAL(5,2) NOT NULL DEFAULT 0.00;",
            "ALTER TABLE `promotions` ADD COLUMN `flat_discount` DECIMAL(18,2) NOT NULL DEFAULT 0.00;",
            "ALTER TABLE `promotions` ADD COLUMN `valid_until` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP;",
            "ALTER TABLE `promotions` ADD COLUMN `is_active` TINYINT(1) NOT NULL DEFAULT 1;",

            "ALTER TABLE `delivery_orders` ADD COLUMN `order_id` BIGINT NOT NULL DEFAULT 0;",
            "ALTER TABLE `delivery_orders` ADD COLUMN `customer_name` VARCHAR(100) NOT NULL DEFAULT '';",
            "ALTER TABLE `delivery_orders` ADD COLUMN `phone` VARCHAR(20) NOT NULL DEFAULT '';",
            "ALTER TABLE `delivery_orders` ADD COLUMN `delivery_address` VARCHAR(255) NOT NULL DEFAULT '';",
            "ALTER TABLE `delivery_orders` ADD COLUMN `delivery_status` VARCHAR(20) NOT NULL DEFAULT 'DISPATCHED';",
            "ALTER TABLE `delivery_orders` ADD COLUMN `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP;",

            "ALTER TABLE `kot_orders` ADD COLUMN `kot_number` VARCHAR(50) NOT NULL DEFAULT '';",
            "ALTER TABLE `kot_orders` ADD COLUMN `order_type` VARCHAR(30) NOT NULL DEFAULT 'DINE_IN';",
            "ALTER TABLE `kot_orders` ADD COLUMN `table_number` VARCHAR(30) NULL;",
            "ALTER TABLE `kot_orders` ADD COLUMN `token_number` VARCHAR(30) NULL;",
            "ALTER TABLE `kot_orders` ADD COLUMN `status` VARCHAR(20) NOT NULL DEFAULT 'PENDING';",
            "ALTER TABLE `kot_orders` ADD COLUMN `total_items` INT NOT NULL DEFAULT 0;",
            "ALTER TABLE `kot_orders` ADD COLUMN `prepared_items` INT NOT NULL DEFAULT 0;",
            "ALTER TABLE `kot_orders` ADD COLUMN `special_instructions` TEXT NULL;",
            "ALTER TABLE `kot_orders` ADD COLUMN `staff_name` VARCHAR(100) NULL;",
            "ALTER TABLE `kot_orders` ADD COLUMN `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP;",
            "ALTER TABLE `kot_orders` ADD COLUMN `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP;",
            "ALTER TABLE `kot_orders` ADD COLUMN `deleted_at` DATETIME NULL;",

            // Support 'success', 'pending', 'failed', 'refunded' in invoice_payments
            "ALTER TABLE `invoice_payments` MODIFY COLUMN `payment_status` VARCHAR(30) NOT NULL DEFAULT 'success';"
        };

        foreach (var sql in alterSqls)
        {
            SafeExecuteSql(conn, sql);
        }

        EnsureColumnExists(conn, "restaurant_orders", "customer_id", "BIGINT NULL");
        EnsureColumnExists(conn, "restaurant_orders", "customer_name", "VARCHAR(120) NULL");
        EnsureColumnExists(conn, "restaurant_orders", "customer_phone", "VARCHAR(20) NULL");
        EnsureColumnExists(conn, "restaurant_orders", "customer_email", "VARCHAR(120) NULL");
        EnsureColumnExists(conn, "restaurant_orders", "packaging_charge", "DECIMAL(18,2) NOT NULL DEFAULT 0.00");
        EnsureColumnExists(conn, "restaurant_orders", "fulfillment_status", "VARCHAR(30) NULL");
        EnsureColumnExists(conn, "restaurant_orders", "payment_status", "VARCHAR(20) NULL");
        EnsureColumnExists(conn, "restaurant_orders", "payment_method", "VARCHAR(30) NULL");
        EnsureColumnExists(conn, "restaurant_orders", "idempotency_key", "VARCHAR(100) NULL");
        EnsureColumnExists(conn, "restaurant_orders", "service_charge", "DECIMAL(18,2) NOT NULL DEFAULT 0.00");
        EnsureColumnExists(conn, "restaurant_orders", "cancellation_reason", "VARCHAR(255) NULL");
        EnsureColumnExists(conn, "restaurant_orders", "cancelled_at", "DATETIME NULL");
        EnsureColumnExists(conn, "restaurant_orders", "cancelled_by", "BIGINT NULL");
        EnsureColumnExists(conn, "restaurant_orders", "cancelled_by_name", "VARCHAR(120) NULL");

        EnsureColumnExists(conn, "invoice_payments", "gateway_provider", "VARCHAR(40) NULL");
        EnsureColumnExists(conn, "invoice_payments", "gateway_order_id", "VARCHAR(100) NULL");
        EnsureColumnExists(conn, "invoice_payments", "gateway_payment_id", "VARCHAR(100) NULL");
        EnsureColumnExists(conn, "invoice_payments", "gateway_signature", "VARCHAR(255) NULL");
        EnsureColumnExists(conn, "invoice_payments", "failure_reason", "VARCHAR(255) NULL");
        EnsureColumnExists(conn, "invoice_payments", "idempotency_key", "VARCHAR(100) NULL");
    }

    private static void EnsureReservationColumns(DbConnection conn)
    {
        EnsureColumnExists(conn, "reservations", "branch_id", "BIGINT NOT NULL DEFAULT 1");
        EnsureColumnExists(conn, "reservations", "outlet_id", "BIGINT NULL DEFAULT 1");
        EnsureColumnExists(conn, "reservations", "reservation_number", "VARCHAR(30) NULL");
        EnsureColumnExists(conn, "reservations", "customer_name", "VARCHAR(100) NULL");
        EnsureColumnExists(conn, "reservations", "phone", "VARCHAR(20) NULL");
        EnsureColumnExists(conn, "reservations", "email", "VARCHAR(120) NULL");
        EnsureColumnExists(conn, "reservations", "seating_preference", "VARCHAR(50) NULL");
        EnsureColumnExists(conn, "reservations", "reservation_date", "DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP");
        EnsureColumnExists(conn, "reservations", "slot_duration_minutes", "INT NOT NULL DEFAULT 120");
        EnsureColumnExists(conn, "reservations", "reservation_amount", "DECIMAL(18,2) NOT NULL DEFAULT 0.00");
        EnsureColumnExists(conn, "reservations", "advance_amount", "DECIMAL(18,2) NOT NULL DEFAULT 0.00");
        EnsureColumnExists(conn, "reservations", "paid_amount", "DECIMAL(18,2) NOT NULL DEFAULT 0.00");
        EnsureColumnExists(conn, "reservations", "remaining_amount", "DECIMAL(18,2) NOT NULL DEFAULT 0.00");
        EnsureColumnExists(conn, "reservations", "payment_status", "VARCHAR(30) NOT NULL DEFAULT 'UNPAID'");
        EnsureColumnExists(conn, "reservations", "notes", "VARCHAR(500) NULL");
        EnsureColumnExists(conn, "reservations", "idempotency_key", "VARCHAR(100) NULL");
        EnsureColumnExists(conn, "reservations", "cancellation_reason", "VARCHAR(255) NULL");
        EnsureColumnExists(conn, "reservations", "cancelled_at", "DATETIME NULL");
        EnsureColumnExists(conn, "reservations", "cancelled_by", "VARCHAR(100) NULL");
        EnsureColumnExists(conn, "reservations", "refund_amount", "DECIMAL(18,2) NOT NULL DEFAULT 0.00");
        EnsureColumnExists(conn, "reservations", "refund_status", "VARCHAR(30) NOT NULL DEFAULT 'NONE'");
        EnsureColumnExists(conn, "reservations", "refund_reference", "VARCHAR(100) NULL");
        EnsureColumnExists(conn, "reservations", "confirmed_at", "DATETIME NULL");
        EnsureColumnExists(conn, "reservations", "modified_at", "DATETIME NULL");
        EnsureColumnExists(conn, "reservations", "created_by", "BIGINT NULL");
        EnsureColumnExists(conn, "reservations", "updated_by", "BIGINT NULL");
        EnsureColumnExists(conn, "reservations", "created_at", "DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP");
        EnsureColumnExists(conn, "reservations", "updated_at", "DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP");
        SafeExecuteSql(conn, "ALTER TABLE `reservations` MODIFY COLUMN `reservation_time` TIME NOT NULL DEFAULT '12:00:00';");
        SafeExecuteSql(conn, "ALTER TABLE `reservations` MODIFY COLUMN `status` VARCHAR(40) NOT NULL DEFAULT 'PENDING_PAYMENT';");
        SafeExecuteSql(conn, "ALTER TABLE `reservations` MODIFY COLUMN `notes` VARCHAR(500) NULL;");
    }

    private static void EnsureOrderAndItemSchema(DbConnection conn)
    {
        // 1. Ensure restaurant_orders table exists
        SafeExecuteSql(conn, @"
            CREATE TABLE IF NOT EXISTS `restaurant_orders` (
                `order_id` BIGINT NOT NULL AUTO_INCREMENT,
                `order_number` VARCHAR(30) NOT NULL,
                `outlet_id` BIGINT NOT NULL DEFAULT 1,
                `order_type` VARCHAR(30) NOT NULL DEFAULT 'DineIn',
                `dining_table_id` BIGINT NULL,
                `booking_id` BIGINT NULL,
                `waiter_id` BIGINT NULL,
                `guests_count` INT NOT NULL DEFAULT 1,
                `order_status` VARCHAR(20) NOT NULL DEFAULT 'Active',
                `special_instructions` TEXT NULL,
                `is_active` TINYINT(1) NOT NULL DEFAULT 1,
                `is_deleted` TINYINT(1) NOT NULL DEFAULT 0,
                `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                `updated_at` DATETIME NULL,
                `created_by` BIGINT NULL,
                `updated_by` BIGINT NULL,
                `branch_id` BIGINT NULL DEFAULT 1,
                `customer_id` BIGINT NULL,
                `customer_name` VARCHAR(120) NULL,
                `customer_phone` VARCHAR(20) NULL,
                `customer_email` VARCHAR(120) NULL,
                `packaging_charge` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
                `fulfillment_status` VARCHAR(30) NULL,
                `payment_status` VARCHAR(20) NULL,
                `payment_method` VARCHAR(30) NULL,
                `idempotency_key` VARCHAR(100) NULL,
                `service_charge` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
                `cancellation_reason` VARCHAR(255) NULL,
                `cancelled_at` DATETIME NULL,
                `cancelled_by` BIGINT NULL,
                `cancelled_by_name` VARCHAR(120) NULL,
                PRIMARY KEY (`order_id`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;");

        // 2. Ensure all columns exist on restaurant_orders
        EnsureColumnExists(conn, "restaurant_orders", "order_number", "VARCHAR(30) NOT NULL DEFAULT 'ORD-1001'");
        EnsureColumnExists(conn, "restaurant_orders", "outlet_id", "BIGINT NOT NULL DEFAULT 1");
        EnsureColumnExists(conn, "restaurant_orders", "order_type", "VARCHAR(30) NOT NULL DEFAULT 'DineIn'");
        EnsureColumnExists(conn, "restaurant_orders", "dining_table_id", "BIGINT NULL");
        EnsureColumnExists(conn, "restaurant_orders", "booking_id", "BIGINT NULL");
        EnsureColumnExists(conn, "restaurant_orders", "waiter_id", "BIGINT NULL");
        EnsureColumnExists(conn, "restaurant_orders", "guests_count", "INT NOT NULL DEFAULT 1");
        EnsureColumnExists(conn, "restaurant_orders", "order_status", "VARCHAR(20) NOT NULL DEFAULT 'Active'");
        EnsureColumnExists(conn, "restaurant_orders", "special_instructions", "TEXT NULL");
        EnsureColumnExists(conn, "restaurant_orders", "is_active", "TINYINT(1) NOT NULL DEFAULT 1");
        EnsureColumnExists(conn, "restaurant_orders", "is_deleted", "TINYINT(1) NOT NULL DEFAULT 0");
        EnsureColumnExists(conn, "restaurant_orders", "created_at", "DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP");
        EnsureColumnExists(conn, "restaurant_orders", "updated_at", "DATETIME NULL");
        EnsureColumnExists(conn, "restaurant_orders", "created_by", "BIGINT NULL");
        EnsureColumnExists(conn, "restaurant_orders", "updated_by", "BIGINT NULL");
        EnsureColumnExists(conn, "restaurant_orders", "branch_id", "BIGINT NULL DEFAULT 1");
        EnsureColumnExists(conn, "restaurant_orders", "customer_id", "BIGINT NULL");
        EnsureColumnExists(conn, "restaurant_orders", "customer_name", "VARCHAR(120) NULL");
        EnsureColumnExists(conn, "restaurant_orders", "customer_phone", "VARCHAR(20) NULL");
        EnsureColumnExists(conn, "restaurant_orders", "customer_email", "VARCHAR(120) NULL");
        EnsureColumnExists(conn, "restaurant_orders", "packaging_charge", "DECIMAL(18,2) NOT NULL DEFAULT 0.00");
        EnsureColumnExists(conn, "restaurant_orders", "fulfillment_status", "VARCHAR(30) NULL");
        EnsureColumnExists(conn, "restaurant_orders", "payment_status", "VARCHAR(20) NULL");
        EnsureColumnExists(conn, "restaurant_orders", "payment_method", "VARCHAR(30) NULL");
        EnsureColumnExists(conn, "restaurant_orders", "idempotency_key", "VARCHAR(100) NULL");
        EnsureColumnExists(conn, "restaurant_orders", "service_charge", "DECIMAL(18,2) NOT NULL DEFAULT 0.00");
        EnsureColumnExists(conn, "restaurant_orders", "cancellation_reason", "VARCHAR(255) NULL");
        EnsureColumnExists(conn, "restaurant_orders", "cancelled_at", "DATETIME NULL");
        EnsureColumnExists(conn, "restaurant_orders", "cancelled_by", "BIGINT NULL");
        EnsureColumnExists(conn, "restaurant_orders", "cancelled_by_name", "VARCHAR(120) NULL");

        // 3. Ensure order_items table exists
        SafeExecuteSql(conn, @"
            CREATE TABLE IF NOT EXISTS `order_items` (
                `order_item_id` BIGINT NOT NULL AUTO_INCREMENT,
                `order_id` BIGINT NOT NULL,
                `kot_id` BIGINT NULL,
                `bot_id` BIGINT NULL,
                `menu_item_id` BIGINT NOT NULL DEFAULT 1,
                `item_id` BIGINT NULL,
                `variant_id` BIGINT NULL,
                `item_name` VARCHAR(150) NOT NULL,
                `unit_price` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
                `quantity` INT NOT NULL DEFAULT 1,
                `total_price` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
                `preparation_notes` TEXT NULL,
                `item_status` VARCHAR(30) NOT NULL DEFAULT 'Queued',
                `is_active` TINYINT(1) NOT NULL DEFAULT 1,
                `is_deleted` TINYINT(1) NOT NULL DEFAULT 0,
                `branch_id` BIGINT NULL,
                `outlet_id` BIGINT NULL DEFAULT 1,
                `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                `updated_at` DATETIME NULL,
                `created_by` BIGINT NULL,
                `updated_by` BIGINT NULL,
                PRIMARY KEY (`order_item_id`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;");

        // 4. Ensure all columns exist on order_items
        EnsureColumnExists(conn, "order_items", "menu_item_id", "BIGINT NOT NULL DEFAULT 1");
        EnsureColumnExists(conn, "order_items", "item_id", "BIGINT NULL DEFAULT NULL");
        EnsureColumnExists(conn, "order_items", "variant_id", "BIGINT NULL");
        EnsureColumnExists(conn, "order_items", "kot_id", "BIGINT NULL");
        EnsureColumnExists(conn, "order_items", "bot_id", "BIGINT NULL");
        EnsureColumnExists(conn, "order_items", "item_name", "VARCHAR(150) NOT NULL DEFAULT ''");
        EnsureColumnExists(conn, "order_items", "unit_price", "DECIMAL(18,2) NOT NULL DEFAULT 0.00");
        EnsureColumnExists(conn, "order_items", "quantity", "INT NOT NULL DEFAULT 1");
        EnsureColumnExists(conn, "order_items", "total_price", "DECIMAL(18,2) NOT NULL DEFAULT 0.00");
        EnsureColumnExists(conn, "order_items", "preparation_notes", "TEXT NULL");
        EnsureColumnExists(conn, "order_items", "item_status", "VARCHAR(30) NOT NULL DEFAULT 'Queued'");
        EnsureColumnExists(conn, "order_items", "is_active", "TINYINT(1) NOT NULL DEFAULT 1");
        EnsureColumnExists(conn, "order_items", "is_deleted", "TINYINT(1) NOT NULL DEFAULT 0");
        EnsureColumnExists(conn, "order_items", "branch_id", "BIGINT NULL DEFAULT 1");
        EnsureColumnExists(conn, "order_items", "outlet_id", "BIGINT NULL DEFAULT 1");
        EnsureColumnExists(conn, "order_items", "created_at", "DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP");
        EnsureColumnExists(conn, "order_items", "updated_at", "DATETIME NULL");
        EnsureColumnExists(conn, "order_items", "created_by", "BIGINT NULL");
        EnsureColumnExists(conn, "order_items", "updated_by", "BIGINT NULL");

        // 5. Ensure legacy column modifications (nullable item_id/kot_id/bot_id so SelfService/pending inserts won't throw 1048/1364)
        SafeExecuteSql(conn, "ALTER TABLE `order_items` MODIFY COLUMN `item_id` BIGINT NULL DEFAULT NULL;");
        SafeExecuteSql(conn, "ALTER TABLE `order_items` MODIFY COLUMN `kot_id` BIGINT UNSIGNED NULL DEFAULT NULL;");
        SafeExecuteSql(conn, "ALTER TABLE `order_items` MODIFY COLUMN `kot_id` BIGINT NULL DEFAULT NULL;");
        SafeExecuteSql(conn, "ALTER TABLE `order_items` MODIFY COLUMN `bot_id` BIGINT UNSIGNED NULL DEFAULT NULL;");
        SafeExecuteSql(conn, "ALTER TABLE `order_items` MODIFY COLUMN `bot_id` BIGINT NULL DEFAULT NULL;");
        SafeExecuteSql(conn, "ALTER TABLE `order_items` MODIFY COLUMN `item_status` VARCHAR(50) NOT NULL DEFAULT 'Queued';");

        // 6. Drop legacy FK constraints that locked order_items to old orders table instead of restaurant_orders
        SafeExecuteSql(conn, "ALTER TABLE `order_items` DROP FOREIGN KEY `fk_oi_order`;");
        SafeExecuteSql(conn, "ALTER TABLE `order_items` DROP FOREIGN KEY `fk_oi_item`;");

        // 7. Sync menu_item_id from item_id if legacy items had item_id but menu_item_id = 0/1
        SafeExecuteSql(conn, "UPDATE `order_items` SET `menu_item_id` = `item_id` WHERE `item_id` IS NOT NULL AND (`menu_item_id` IS NULL OR `menu_item_id` <= 0);");

        // 8. Ensure essential menu item 'Ragi Mudda & Egg Curry' exists at price 169.00
        SafeExecuteSql(conn, @"
            INSERT INTO `menu_items` (`dish_name`, `category`, `price`, `dietary_type`, `spice_level`, `prep_time_minutes`, `short_description`, `image_url`, `is_chefs_special`, `is_available`, `branch_id`, `outlet_id`)
            SELECT 'Ragi Mudda & Egg Curry', 'Lunch Menu', 169.00, 'Non-Veg', 2, 15, 'Nutritious steamed ragi mudda served with spicy egg curry gravy.', '/assets/curries/kadai-chicken.jpg', 0, 1, 1, 1
            WHERE NOT EXISTS (SELECT 1 FROM `menu_items` WHERE `dish_name` = 'Ragi Mudda & Egg Curry');");
    }

    private static void EnsureInvoiceSchema(DbConnection conn)
    {
        EnsureColumnExists(conn, "invoices", "order_id", "BIGINT NOT NULL DEFAULT 0");
        EnsureColumnExists(conn, "invoices", "order_number", "VARCHAR(50) NULL");
        EnsureColumnExists(conn, "invoices", "branch_id", "BIGINT NULL DEFAULT 1");
        EnsureColumnExists(conn, "invoices", "order_type", "VARCHAR(50) NULL DEFAULT 'DineIn'");
        EnsureColumnExists(conn, "invoices", "customer_name", "VARCHAR(150) NULL");
        EnsureColumnExists(conn, "invoices", "customer_phone", "VARCHAR(20) NULL");
        EnsureColumnExists(conn, "invoices", "invoice_number", "VARCHAR(50) NOT NULL DEFAULT ''");
        EnsureColumnExists(conn, "invoices", "subtotal", "DECIMAL(18,2) NOT NULL DEFAULT 0.00");
        EnsureColumnExists(conn, "invoices", "taxable_amount", "DECIMAL(18,2) NOT NULL DEFAULT 0.00");
        EnsureColumnExists(conn, "invoices", "gst_percent", "DECIMAL(5,2) NOT NULL DEFAULT 5.00");
        EnsureColumnExists(conn, "invoices", "cgst_amount", "DECIMAL(18,2) NOT NULL DEFAULT 0.00");
        EnsureColumnExists(conn, "invoices", "sgst_amount", "DECIMAL(18,2) NOT NULL DEFAULT 0.00");
        EnsureColumnExists(conn, "invoices", "tax_amount", "DECIMAL(18,2) NOT NULL DEFAULT 0.00");
        EnsureColumnExists(conn, "invoices", "discount_amount", "DECIMAL(18,2) NOT NULL DEFAULT 0.00");
        EnsureColumnExists(conn, "invoices", "service_charge_percent", "DECIMAL(5,2) NOT NULL DEFAULT 0.00");
        EnsureColumnExists(conn, "invoices", "service_charge_amount", "DECIMAL(18,2) NOT NULL DEFAULT 0.00");
        EnsureColumnExists(conn, "invoices", "service_charge", "DECIMAL(18,2) NOT NULL DEFAULT 0.00");
        EnsureColumnExists(conn, "invoices", "rounding_adjustment", "DECIMAL(18,2) NOT NULL DEFAULT 0.00");
        EnsureColumnExists(conn, "invoices", "round_off", "DECIMAL(18,2) NOT NULL DEFAULT 0.00");
        EnsureColumnExists(conn, "invoices", "total_amount", "DECIMAL(18,2) NOT NULL DEFAULT 0.00");
        EnsureColumnExists(conn, "invoices", "paid_amount", "DECIMAL(18,2) NOT NULL DEFAULT 0.00");
        EnsureColumnExists(conn, "invoices", "amount_paid", "DECIMAL(18,2) NOT NULL DEFAULT 0.00");
        EnsureColumnExists(conn, "invoices", "payment_status", "VARCHAR(30) NULL DEFAULT 'PAID'");
        EnsureColumnExists(conn, "invoices", "status", "VARCHAR(50) NOT NULL DEFAULT 'UNPAID'");
        EnsureColumnExists(conn, "invoices", "invoice_date", "DATETIME NULL DEFAULT CURRENT_TIMESTAMP");
        EnsureColumnExists(conn, "invoices", "created_at", "DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP");
        EnsureColumnExists(conn, "invoices", "updated_at", "DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP");

        // invoice_payments columns
        EnsureColumnExists(conn, "invoice_payments", "amount", "DECIMAL(18,2) NOT NULL DEFAULT 0.00");
        EnsureColumnExists(conn, "invoice_payments", "amount_paid", "DECIMAL(18,2) NOT NULL DEFAULT 0.00");
        EnsureColumnExists(conn, "invoice_payments", "payment_mode", "VARCHAR(30) NOT NULL DEFAULT 'CASH'");
        EnsureColumnExists(conn, "invoice_payments", "payment_method", "VARCHAR(20) NULL DEFAULT 'CASH'");
        EnsureColumnExists(conn, "invoice_payments", "transaction_reference", "VARCHAR(100) NULL");
        EnsureColumnExists(conn, "invoice_payments", "txn_reference", "VARCHAR(100) NULL");
        EnsureColumnExists(conn, "invoice_payments", "payment_status", "VARCHAR(20) NULL DEFAULT 'SUCCESS'");
        EnsureColumnExists(conn, "invoice_payments", "gateway_provider", "VARCHAR(40) NULL");
        EnsureColumnExists(conn, "invoice_payments", "gateway_order_id", "VARCHAR(100) NULL");
        EnsureColumnExists(conn, "invoice_payments", "gateway_payment_id", "VARCHAR(100) NULL");
        EnsureColumnExists(conn, "invoice_payments", "gateway_signature", "VARCHAR(255) NULL");
        EnsureColumnExists(conn, "invoice_payments", "failure_reason", "VARCHAR(255) NULL");
        EnsureColumnExists(conn, "invoice_payments", "idempotency_key", "VARCHAR(100) NULL");
        EnsureColumnExists(conn, "invoice_payments", "paid_at", "DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP");
    }

    private static void EnsureCustomerAuthSchema(DbConnection conn)
    {
        EnsureColumnExists(conn, "customers", "password_hash", "VARCHAR(255) NULL");
        EnsureColumnExists(conn, "customers", "role", "VARCHAR(30) NOT NULL DEFAULT 'Customer'");
        EnsureColumnExists(conn, "customers", "is_active", "TINYINT(1) NOT NULL DEFAULT 1");
        EnsureColumnExists(conn, "customers", "is_verified", "TINYINT(1) NOT NULL DEFAULT 0");
        EnsureColumnExists(conn, "customers", "verified_at", "DATETIME NULL");
        EnsureColumnExists(conn, "customers", "last_login", "DATETIME NULL");
        EnsureColumnExists(conn, "customers", "registered_branch_id", "BIGINT UNSIGNED NULL");
        EnsureColumnExists(conn, "customers", "failed_login_attempts", "INT NOT NULL DEFAULT 0");
        EnsureColumnExists(conn, "customers", "lockout_until", "DATETIME NULL");
        EnsureColumnExists(conn, "customers", "token_version", "INT NOT NULL DEFAULT 1");
        EnsureColumnExists(conn, "customers", "deleted_at", "DATETIME NULL");
        EnsureColumnExists(conn, "customers", "branch_id", "BIGINT NULL");
        EnsureColumnExists(conn, "customers", "outlet_id", "BIGINT NULL DEFAULT 1");

        SafeExecuteSql(conn, "UPDATE `customers` SET `role` = 'Customer' WHERE `role` IS NULL OR `role` = '';");
        SafeExecuteSql(conn, "UPDATE `customers` SET `token_version` = 1 WHERE `token_version` IS NULL OR `token_version` < 1;");
        SafeExecuteSql(conn, "CREATE INDEX `idx_customers_email` ON `customers` (`email`);");

        SafeExecuteSql(conn, @"
            CREATE TABLE IF NOT EXISTS `customer_otp_tokens` (
                `otp_id` BIGINT NOT NULL AUTO_INCREMENT,
                `customer_id` BIGINT NOT NULL,
                `purpose` VARCHAR(40) NOT NULL DEFAULT 'ACCOUNT_VERIFY',
                `channel` VARCHAR(30) NOT NULL DEFAULT 'EMAIL_AND_PHONE',
                `target_identifier` VARCHAR(150) NOT NULL,
                `otp_hash` VARCHAR(255) NOT NULL,
                `reset_token_hash` VARCHAR(128) NULL,
                `expires_at` DATETIME NOT NULL,
                `verified_at` DATETIME NULL,
                `used_at` DATETIME NULL,
                `invalidated_at` DATETIME NULL,
                `attempts` INT NOT NULL DEFAULT 0,
                `max_attempts` INT NOT NULL DEFAULT 5,
                `ip_address` VARCHAR(64) NULL,
                `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (`otp_id`),
                KEY `idx_cust_otp_lookup` (`customer_id`, `purpose`, `created_at`),
                KEY `idx_cust_otp_reset_hash` (`reset_token_hash`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;");

        SafeExecuteSql(conn, @"
            CREATE TABLE IF NOT EXISTS `customer_refresh_tokens` (
                `refresh_token_id` BIGINT NOT NULL AUTO_INCREMENT,
                `customer_id` BIGINT NOT NULL,
                `token_hash` VARCHAR(128) NOT NULL,
                `family_id` VARCHAR(64) NOT NULL,
                `remember_me` TINYINT(1) NOT NULL DEFAULT 0,
                `expires_at` DATETIME NOT NULL,
                `revoked_at` DATETIME NULL,
                `revoked_reason` VARCHAR(100) NULL,
                `replaced_by_token_hash` VARCHAR(128) NULL,
                `created_by_ip` VARCHAR(64) NULL,
                `revoked_by_ip` VARCHAR(64) NULL,
                `user_agent` VARCHAR(255) NULL,
                `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (`refresh_token_id`),
                UNIQUE KEY `uk_cust_rt_token_hash` (`token_hash`),
                KEY `idx_cust_rt_customer` (`customer_id`, `revoked_at`, `expires_at`),
                KEY `idx_cust_rt_family` (`family_id`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;");
    }

    private static void EnsureReservationSchema(DbConnection conn)
    {
        EnsureReservationColumns(conn);

        EnsureColumnExists(conn, "reservation_payments", "customer_id", "BIGINT NULL");
        EnsureColumnExists(conn, "reservation_payments", "payment_type", "VARCHAR(20) NOT NULL DEFAULT 'ADVANCE'");
        EnsureColumnExists(conn, "reservation_payments", "gateway_provider", "VARCHAR(40) NULL");
        EnsureColumnExists(conn, "reservation_payments", "gateway_order_id", "VARCHAR(100) NULL");
        EnsureColumnExists(conn, "reservation_payments", "gateway_payment_id", "VARCHAR(100) NULL");
        EnsureColumnExists(conn, "reservation_payments", "gateway_signature", "VARCHAR(255) NULL");
        EnsureColumnExists(conn, "reservation_payments", "transaction_reference", "VARCHAR(100) NULL");
        EnsureColumnExists(conn, "reservation_payments", "refund_reference", "VARCHAR(100) NULL");
        EnsureColumnExists(conn, "reservation_payments", "idempotency_key", "VARCHAR(100) NULL");
        EnsureColumnExists(conn, "reservation_payments", "failure_reason", "VARCHAR(255) NULL");
        EnsureColumnExists(conn, "reservation_payments", "paid_at", "DATETIME NULL");

        SafeExecuteSql(conn, "UPDATE `reservations` SET `reservation_number` = CONCAT('RES-', 1000 + `reservation_id`) WHERE `reservation_number` IS NULL OR `reservation_number` = '';");
        SafeExecuteSql(conn, "UPDATE `reservations` SET `slot_duration_minutes` = 120 WHERE `slot_duration_minutes` IS NULL OR `slot_duration_minutes` <= 0;");
        SafeExecuteSql(conn, "UPDATE `reservations` SET `payment_status` = 'UNPAID' WHERE `payment_status` IS NULL OR `payment_status` = '';");
        SafeExecuteSql(conn, "UPDATE `reservations` SET `refund_status` = 'NONE' WHERE `refund_status` IS NULL OR `refund_status` = '';");
        SafeExecuteSql(conn, "CREATE UNIQUE INDEX `uk_reservations_number` ON `reservations` (`reservation_number`);");
        SafeExecuteSql(conn, "CREATE INDEX `idx_reservations_table_date_status` ON `reservations` (`table_id`, `reservation_date`, `status`);");
        SafeExecuteSql(conn, "CREATE INDEX `idx_reservations_phone` ON `reservations` (`phone`);");
        SafeExecuteSql(conn, "CREATE INDEX `idx_reservations_idempotency` ON `reservations` (`idempotency_key`);");

        // Phase 3.31B SaaS extensions (non-destructive, idempotent)
        EnsureColumnExists(conn, "branches", "branch_code", "VARCHAR(80) NULL AFTER `branch_name`");
        SafeExecuteSql(conn, @"
            CREATE TABLE IF NOT EXISTS `saas_billing_invoices` (
                `saas_billing_invoice_id` BIGINT NOT NULL AUTO_INCREMENT,
                `organization_id` BIGINT NOT NULL,
                `invoice_number` VARCHAR(60) NOT NULL,
                `plan_name` VARCHAR(100) NOT NULL,
                `amount` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
                `due_date` DATETIME NOT NULL,
                `status` VARCHAR(30) NOT NULL DEFAULT 'Pending',
                `payment_reference` VARCHAR(120) NULL,
                `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                PRIMARY KEY (`saas_billing_invoice_id`),
                UNIQUE KEY `uq_saas_billing_invoice_number` (`invoice_number`),
                KEY `ix_saas_billing_org_status` (`organization_id`, `status`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;");
        SafeExecuteSql(conn, @"
            CREATE TABLE IF NOT EXISTS `support_tickets` (
                `support_ticket_id` BIGINT NOT NULL AUTO_INCREMENT,
                `organization_id` BIGINT NOT NULL,
                `ticket_number` VARCHAR(50) NOT NULL,
                `subject` VARCHAR(200) NOT NULL,
                `priority` VARCHAR(20) NOT NULL DEFAULT 'Medium',
                `status` VARCHAR(30) NOT NULL DEFAULT 'Open',
                `description` TEXT NULL,
                `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                PRIMARY KEY (`support_ticket_id`),
                UNIQUE KEY `uq_support_ticket_number` (`ticket_number`),
                KEY `ix_support_ticket_org_prio_status` (`organization_id`, `priority`, `status`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;");
        SafeExecuteSql(conn, @"
            CREATE TABLE IF NOT EXISTS `support_ticket_notes` (
                `support_ticket_note_id` BIGINT NOT NULL AUTO_INCREMENT,
                `support_ticket_id` BIGINT NOT NULL,
                `author_user_id` BIGINT NULL,
                `note` TEXT NOT NULL,
                `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (`support_ticket_note_id`),
                KEY `ix_support_ticket_notes_ticket` (`support_ticket_id`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;");
        SafeExecuteSql(conn, @"
            CREATE TABLE IF NOT EXISTS `subscription_plans` (
                `subscription_plan_id` BIGINT NOT NULL AUTO_INCREMENT,
                `plan_key` VARCHAR(60) NOT NULL,
                `plan_name` VARCHAR(100) NOT NULL,
                `description` VARCHAR(500) NULL,
                `monthly_price_inr` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
                `annual_price_inr` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
                `annual_discount_percent` DECIMAL(5,2) NOT NULL DEFAULT 20.00,
                `branch_limit` INT NOT NULL DEFAULT 1,
                `user_limit` INT NOT NULL DEFAULT 15,
                `trial_days` INT NOT NULL DEFAULT 14,
                `enabled_modules_json` TEXT NULL,
                `is_custom` TINYINT(1) NOT NULL DEFAULT 0,
                `is_active` TINYINT(1) NOT NULL DEFAULT 1,
                `display_order` INT NOT NULL DEFAULT 0,
                `created_by_user_id` BIGINT NULL,
                `updated_by_user_id` BIGINT NULL,
                `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
                PRIMARY KEY (`subscription_plan_id`),
                UNIQUE KEY `ux_subscription_plans_plan_key` (`plan_key`),
                KEY `ix_subscription_plans_active_order` (`is_active`, `display_order`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;");
        SafeExecuteSql(conn, @"
            CREATE TABLE IF NOT EXISTS `custom_pricing_quotes` (
                `custom_pricing_quote_id` BIGINT NOT NULL AUTO_INCREMENT,
                `quote_code` VARCHAR(40) NOT NULL,
                `organization_id` BIGINT NULL,
                `base_plan_id` BIGINT NULL,
                `customer_name` VARCHAR(160) NULL,
                `contact_email` VARCHAR(150) NULL,
                `branch_count` INT NOT NULL DEFAULT 1,
                `user_count` INT NOT NULL DEFAULT 15,
                `billing_cycle` VARCHAR(20) NOT NULL DEFAULT 'monthly',
                `selected_addons_json` TEXT NULL,
                `base_price_inr` DECIMAL(12,2) NOT NULL DEFAULT 1499.00,
                `extra_branches_cost_inr` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
                `extra_users_cost_inr` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
                `addons_cost_inr` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
                `discount_percent` DECIMAL(5,2) NOT NULL DEFAULT 0.00,
                `monthly_price_inr` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
                `annual_price_inr` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
                `status` VARCHAR(30) NOT NULL DEFAULT 'Draft',
                `notes` VARCHAR(1000) NULL,
                `created_by_user_id` BIGINT NULL,
                `approved_by_user_id` BIGINT NULL,
                `approved_at` DATETIME(6) NULL,
                `expires_at` DATETIME(6) NULL,
                `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
                PRIMARY KEY (`custom_pricing_quote_id`),
                UNIQUE KEY `ux_custom_pricing_quotes_code` (`quote_code`),
                KEY `ix_cpq_org_status` (`organization_id`, `status`),
                KEY `ix_cpq_base_plan` (`base_plan_id`),
                KEY `ix_cpq_status_created` (`status`, `created_at`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;");
        SafeExecuteSql(conn, "ALTER TABLE `tenant_subscriptions` ADD COLUMN `subscription_plan_id` BIGINT NULL AFTER `organization_id`;");
        SafeExecuteSql(conn, "ALTER TABLE `tenant_subscriptions` ADD INDEX `ix_tsub_plan_id` (`subscription_plan_id`);");

        // Phase 3.77: Multi-Brand Management
        SafeExecuteSql(conn, @"
            CREATE TABLE IF NOT EXISTS `brands` (
                `brand_id` BIGINT NOT NULL AUTO_INCREMENT,
                `organization_id` BIGINT NULL,
                `brand_name` VARCHAR(160) NOT NULL,
                `brand_key` VARCHAR(80) NOT NULL,
                `description` VARCHAR(500) NULL,
                `logo_url` VARCHAR(1000) NULL,
                `contact_email` VARCHAR(150) NULL,
                `contact_phone` VARCHAR(25) NULL,
                `status` VARCHAR(30) NOT NULL DEFAULT 'Active',
                `created_by_user_id` BIGINT NULL,
                `updated_by_user_id` BIGINT NULL,
                `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
                `deleted_at` DATETIME(6) NULL,
                PRIMARY KEY (`brand_id`),
                UNIQUE KEY `ux_brands_brand_key` (`brand_key`),
                KEY `ix_brands_organization_id` (`organization_id`),
                KEY `ix_brands_status` (`status`),
                KEY `ix_brands_deleted_at` (`deleted_at`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;");
        EnsureColumnExists(conn, "brands", "brand_name", "VARCHAR(160) NOT NULL DEFAULT ''");
        EnsureColumnExists(conn, "brands", "contact_email", "VARCHAR(150) NULL");
        EnsureColumnExists(conn, "brands", "contact_phone", "VARCHAR(25) NULL");
        EnsureColumnExists(conn, "brands", "created_by_user_id", "BIGINT NULL");
        EnsureColumnExists(conn, "brands", "updated_by_user_id", "BIGINT NULL");
        EnsureColumnExists(conn, "brands", "deleted_at", "DATETIME(6) NULL");

        SafeExecuteSql(conn, @"
            CREATE TABLE IF NOT EXISTS `brand_tenants` (
                `brand_tenant_id` BIGINT NOT NULL AUTO_INCREMENT,
                `brand_id` BIGINT NOT NULL,
                `organization_id` BIGINT NOT NULL,
                `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                PRIMARY KEY (`brand_tenant_id`),
                UNIQUE KEY `ux_brand_tenants_brand_org` (`brand_id`, `organization_id`),
                KEY `ix_brand_tenants_organization_id` (`organization_id`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;");

        SafeExecuteSql(conn, @"
            CREATE TABLE IF NOT EXISTS `brand_restaurants` (
                `brand_restaurant_id` BIGINT NOT NULL AUTO_INCREMENT,
                `brand_id` BIGINT NOT NULL,
                `organization_id` BIGINT NOT NULL,
                `restaurant_id` BIGINT NOT NULL,
                `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                PRIMARY KEY (`brand_restaurant_id`),
                UNIQUE KEY `ux_brand_restaurants_brand_rest` (`brand_id`, `restaurant_id`),
                KEY `ix_brand_restaurants_organization_id` (`organization_id`),
                KEY `ix_brand_restaurants_restaurant_id` (`restaurant_id`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;");

        // Phase 3.78 / 3.83: Persistent Super Admin Notifications
        SafeExecuteSql(conn, @"
            CREATE TABLE IF NOT EXISTS `platform_notifications` (
                `notification_id` BIGINT NOT NULL AUTO_INCREMENT,
                `scope` VARCHAR(30) NOT NULL DEFAULT 'Platform',
                `organization_id` BIGINT NULL,
                `target_user_id` BIGINT NULL,
                `title` VARCHAR(200) NOT NULL,
                `message` VARCHAR(2000) NOT NULL,
                `category` VARCHAR(50) NOT NULL DEFAULT 'System',
                `severity` VARCHAR(20) NOT NULL DEFAULT 'INFO',
                `status` VARCHAR(20) NOT NULL DEFAULT 'Unread',
                `source_type` VARCHAR(60) NULL,
                `source_record_id` BIGINT NULL,
                `action_module` VARCHAR(60) NULL,
                `action_record_id` BIGINT NULL,
                `dedupe_key` VARCHAR(120) NULL,
                `created_by_user_id` BIGINT NULL,
                `read_by_user_id` BIGINT NULL,
                `read_at` DATETIME(6) NULL,
                `archived_by_user_id` BIGINT NULL,
                `archived_at` DATETIME(6) NULL,
                `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
                PRIMARY KEY (`notification_id`),
                UNIQUE KEY `ux_platform_notifications_dedupe_key` (`dedupe_key`),
                KEY `ix_pn_created_at` (`created_at`),
                KEY `ix_pn_scope_status_created` (`scope`, `status`, `created_at`),
                KEY `ix_pn_status_severity_category_created` (`status`, `severity`, `category`, `created_at`),
                KEY `ix_pn_org_status_created` (`organization_id`, `status`, `created_at`),
                KEY `ix_pn_target_user_status` (`target_user_id`, `status`),
                KEY `ix_pn_read_at` (`read_at`),
                KEY `ix_pn_archived_at` (`archived_at`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;");

        // Phase 3.79 / 3.84: Server-side User Sessions & JWT Revocation
        SafeExecuteSql(conn, @"
            CREATE TABLE IF NOT EXISTS `user_sessions` (
                `user_session_id` BIGINT NOT NULL AUTO_INCREMENT,
                `session_key` VARCHAR(64) NOT NULL,
                `user_id` BIGINT NOT NULL,
                `organization_id` BIGINT NULL,
                `restaurant_id` BIGINT NULL,
                `branch_id` BIGINT NULL,
                `role_name` VARCHAR(60) NOT NULL DEFAULT '',
                `ip_address` VARCHAR(64) NULL,
                `user_agent` VARCHAR(512) NULL,
                `device_summary` VARCHAR(160) NULL,
                `status` VARCHAR(20) NOT NULL DEFAULT 'Active',
                `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                `last_activity_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                `expires_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                `revoked_at` DATETIME(6) NULL,
                `revoked_by_user_id` BIGINT NULL,
                `revocation_reason` VARCHAR(500) NULL,
                `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
                PRIMARY KEY (`user_session_id`),
                UNIQUE KEY `ux_user_sessions_session_key` (`session_key`),
                KEY `ix_us_user_status_expires` (`user_id`, `status`, `expires_at`),
                KEY `ix_us_org_status_created` (`organization_id`, `status`, `created_at`),
                KEY `ix_us_status_created` (`status`, `created_at`),
                KEY `ix_us_revoked_by_user_id` (`revoked_by_user_id`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;");
        EnsureColumnExists(conn, "user_sessions", "organization_id", "BIGINT NULL");
        EnsureColumnExists(conn, "user_sessions", "restaurant_id", "BIGINT NULL");
        EnsureColumnExists(conn, "user_sessions", "branch_id", "BIGINT NULL");
        EnsureColumnExists(conn, "user_sessions", "role_name", "VARCHAR(60) NOT NULL DEFAULT ''");
        EnsureColumnExists(conn, "user_sessions", "ip_address", "VARCHAR(64) NULL");
        EnsureColumnExists(conn, "user_sessions", "user_agent", "VARCHAR(512) NULL");
        EnsureColumnExists(conn, "user_sessions", "device_summary", "VARCHAR(160) NULL");
        EnsureColumnExists(conn, "user_sessions", "status", "VARCHAR(20) NOT NULL DEFAULT 'Active'");
        EnsureColumnExists(conn, "user_sessions", "created_at", "DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)");
        EnsureColumnExists(conn, "user_sessions", "last_activity_at", "DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)");
        EnsureColumnExists(conn, "user_sessions", "expires_at", "DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)");
        EnsureColumnExists(conn, "user_sessions", "revoked_at", "DATETIME(6) NULL");
        EnsureColumnExists(conn, "user_sessions", "revoked_by_user_id", "BIGINT NULL");
        EnsureColumnExists(conn, "user_sessions", "revocation_reason", "VARCHAR(500) NULL");
        EnsureColumnExists(conn, "user_sessions", "updated_at", "DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)");
        SafeExecuteSql(conn, "ALTER TABLE `user_sessions` MODIFY COLUMN `revocation_reason` VARCHAR(500) NULL;");
        SafeExecuteSql(conn, "ALTER TABLE `user_sessions` ADD INDEX `ix_us_user_status_expires` (`user_id`, `status`, `expires_at`);");
        SafeExecuteSql(conn, "ALTER TABLE `user_sessions` ADD INDEX `ix_us_org_status_created` (`organization_id`, `status`, `created_at`);");
        SafeExecuteSql(conn, "ALTER TABLE `user_sessions` ADD INDEX `ix_us_status_created` (`status`, `created_at`);");
    }

    private static void SafeExecuteSql(DbConnection conn, string sql)
    {
        try
        {
            using var cmd = conn.CreateCommand();
            cmd.CommandText = sql;
            cmd.ExecuteNonQuery();
        }
        catch { }
    }

    private static void EnsureColumnExists(DbConnection conn, string tableName, string columnName, string columnDefinition)
    {
        try
        {
            using var checkCmd = conn.CreateCommand();
            checkCmd.CommandText = @"
                SELECT COUNT(*) 
                FROM information_schema.COLUMNS 
                WHERE TABLE_SCHEMA = DATABASE() 
                  AND TABLE_NAME = @tbl 
                  AND COLUMN_NAME = @col";

            var pTbl = checkCmd.CreateParameter();
            pTbl.ParameterName = "@tbl";
            pTbl.Value = tableName;
            checkCmd.Parameters.Add(pTbl);

            var pCol = checkCmd.CreateParameter();
            pCol.ParameterName = "@col";
            pCol.Value = columnName;
            checkCmd.Parameters.Add(pCol);

            var count = Convert.ToInt32(checkCmd.ExecuteScalar() ?? 0);
            if (count == 0)
            {
                using var alterCmd = conn.CreateCommand();
                alterCmd.CommandText = $"ALTER TABLE `{tableName}` ADD COLUMN `{columnName}` {columnDefinition}";
                alterCmd.ExecuteNonQuery();
            }
        }
        catch { }
    }

    private static void EnsureStoredProcedures(AppDbContext context)
    {
        try
        {
            string baseDir = AppDomain.CurrentDomain.BaseDirectory;
            string sqlPath = Path.Combine(baseDir, "Documentation", "HMS_POS_STORED_PROCEDURES.sql");
            if (!File.Exists(sqlPath))
            {
                sqlPath = Path.Combine(Directory.GetCurrentDirectory(), "Documentation", "HMS_POS_STORED_PROCEDURES.sql");
            }
            if (!File.Exists(sqlPath))
            {
                sqlPath = Path.Combine(Directory.GetCurrentDirectory(), "HMS", "Documentation", "HMS_POS_STORED_PROCEDURES.sql");
            }

            if (!File.Exists(sqlPath)) return;

            string script = File.ReadAllText(sqlPath);
            var procedureBlocks = script.Split(new[] { "DROP PROCEDURE IF EXISTS" }, StringSplitOptions.RemoveEmptyEntries);

            var conn = context.Database.GetDbConnection();
            if (conn.State != System.Data.ConnectionState.Open)
            {
                conn.Open();
            }


            SafeExecuteSql(conn, "SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci;");
            SafeExecuteSql(conn, "SET collation_connection = utf8mb4_unicode_ci;");

            foreach (var block in procedureBlocks)
            {
                var trimmedBlock = block.Trim();
                if (string.IsNullOrWhiteSpace(trimmedBlock) || trimmedBlock.StartsWith("--")) continue;

                string fullBlockSql = "DROP PROCEDURE IF EXISTS " + trimmedBlock;
                int createIdx = fullBlockSql.IndexOf("CREATE PROCEDURE", StringComparison.OrdinalIgnoreCase);

                if (createIdx > 0)
                {
                    string dropStmt = fullBlockSql.Substring(0, createIdx).Trim();
                    string createStmt = fullBlockSql.Substring(createIdx).Trim();

                    if (dropStmt.EndsWith(";")) dropStmt = dropStmt.Substring(0, dropStmt.Length - 1).Trim();
                    if (createStmt.EndsWith(";")) createStmt = createStmt.Substring(0, createStmt.Length - 1).Trim();

                    using (var dropCmd = conn.CreateCommand())
                    {
                        dropCmd.CommandText = dropStmt;
                        try { dropCmd.ExecuteNonQuery(); } catch { }
                    }

                    using (var createCmd = conn.CreateCommand())
                    {
                        createCmd.CommandText = createStmt;
                        try { createCmd.ExecuteNonQuery(); } catch { }
                    }
                }
            }
        }
        catch { }
    }

    private static void EnsureSaasSeeds(
        AppDbContext context,
        Role superAdminRole,
        Role adminRole,
        Role posRole,
        Role kotRole)
    {
        try
        {
            if (!context.Organizations.Any(o => o.Slug == "pirnav-default-org"))
            {
                var defaultOrg = new Organization
                {
                    Name = "PIRNAV Default Organization",
                    Slug = "pirnav-default-org",
                    Status = "Active",
                    CreatedAt = DateTime.UtcNow,
                    UpdatedAt = DateTime.UtcNow
                };
                context.Organizations.Add(defaultOrg);
                context.SaveChanges();

                var defaultRestaurant = new Restaurant
                {
                    OrganizationId = defaultOrg.OrganizationId,
                    Name = "Default Restaurant",
                    Code = "default-restaurant",
                    Status = "Active",
                    CreatedAt = DateTime.UtcNow,
                    UpdatedAt = DateTime.UtcNow
                };
                context.Restaurants.Add(defaultRestaurant);
                context.SaveChanges();

                var unlinkedBranches = context.Branches.Where(b => b.RestaurantId == null).ToList();
                foreach (var b in unlinkedBranches)
                {
                    b.RestaurantId = defaultRestaurant.RestaurantId;
                }
                if (unlinkedBranches.Count > 0) context.SaveChanges();
            }

            if (!context.PlatformSettings.Any(p => p.SettingKey == "default"))
            {
                context.PlatformSettings.Add(new PlatformSetting
                {
                    SettingKey = "default",
                    PlatformName = "PIRNAV",
                    RequireManualApproval = true,
                    DefaultCurrency = "INR",
                    DefaultTaxRate = 5.00m,
                    NotifyOnRegistration = true,
                    CreatedAt = DateTime.UtcNow,
                    UpdatedAt = DateTime.UtcNow
                });
                context.SaveChanges();
            }

            var rolePerms = new (Role Role, string Key, string[] Perms)[]
            {
                (superAdminRole, "PlatformSuperAdmin", new[] { "orders.view", "orders.create", "orders.settle", "invoices.view", "invoices.void", "reports.view", "staff.manage", "branches.manage", "inventory.manage", "settings.edit", "roles.manage" }),
                (adminRole, "Admin", new[] { "orders.view", "orders.create", "orders.settle", "invoices.view", "invoices.void", "reports.view", "staff.manage", "branches.manage", "inventory.manage", "settings.edit", "roles.manage" }),
                (posRole, "User POS", new[] { "orders.view", "orders.create", "orders.settle", "invoices.view" }),
                (kotRole, "Kitchen KOT", new[] { "orders.view" }),
            };

            foreach (var (role, key, perms) in rolePerms)
            {
                foreach (var p in perms)
                {
                    if (!context.RolePermissions.Any(rp => rp.RoleId == role.RoleId && rp.PermissionKey == p))
                    {
                        context.RolePermissions.Add(new RolePermission
                        {
                            RoleId = role.RoleId,
                            RoleKey = key,
                            PermissionKey = p,
                            IsGranted = true,
                            CreatedAt = DateTime.UtcNow,
                            UpdatedAt = DateTime.UtcNow
                        });
                    }
                }
            }
            context.SaveChanges();

            // Ensure branch codes are populated
            var branchesWithoutCode = context.Branches.Where(b => string.IsNullOrEmpty(b.BranchCode)).ToList();
            foreach (var b in branchesWithoutCode)
            {
                b.BranchCode = b.BranchId switch
                {
                    1 => "blr-bhanu-bistro",
                    2 => "hyd-hitech-city",
                    3 => "mum-bandra-west",
                    _ => $"branch-{b.BranchId}"
                };
            }
            if (branchesWithoutCode.Count > 0) context.SaveChanges();

            // Seed persistent subscription plans if missing (never overwrites customized plans)
            var nowSeed = DateTime.UtcNow;
            var baselinePlans = new[]
            {
                new SubscriptionPlan
                {
                    PlanKey = "single-outlet",
                    PlanName = "Single Outlet",
                    Description = "Core single-branch restaurant POS, KOT, and QR self-service plan",
                    MonthlyPriceInr = 2499.00m,
                    AnnualDiscountPercent = 20.00m,
                    AnnualPriceInr = 23990.40m,
                    BranchLimit = 1,
                    UserLimit = 15,
                    TrialDays = 14,
                    EnabledModulesJson = "[\"Dine-In POS\",\"Takeaway\",\"Kitchen KOT\",\"QR Self-Service\"]",
                    IsCustom = false,
                    IsActive = true,
                    DisplayOrder = 1,
                    CreatedAt = nowSeed,
                    UpdatedAt = nowSeed
                },
                new SubscriptionPlan
                {
                    PlanKey = "growth-multi",
                    PlanName = "Growth Multi-Branch",
                    Description = "Multi-outlet restaurant plan with centralized reporting and branch management",
                    MonthlyPriceInr = 4999.00m,
                    AnnualDiscountPercent = 20.00m,
                    AnnualPriceInr = 47990.40m,
                    BranchLimit = 5,
                    UserLimit = 60,
                    TrialDays = 14,
                    EnabledModulesJson = "[\"Dine-In POS\",\"Takeaway\",\"Kitchen KOT\",\"QR Self-Service\",\"Multi-Branch\",\"Centralized Reports\"]",
                    IsCustom = false,
                    IsActive = true,
                    DisplayOrder = 2,
                    CreatedAt = nowSeed,
                    UpdatedAt = nowSeed
                },
                new SubscriptionPlan
                {
                    PlanKey = "enterprise",
                    PlanName = "Enterprise Chain",
                    Description = "Multi-brand enterprise hospitality plan with custom RBAC, audit logs, and priority SLA",
                    MonthlyPriceInr = 0.00m,
                    AnnualDiscountPercent = 20.00m,
                    AnnualPriceInr = 0.00m,
                    BranchLimit = 9999,
                    UserLimit = 9999,
                    TrialDays = 14,
                    EnabledModulesJson = "[\"Dine-In POS\",\"Takeaway\",\"Kitchen KOT\",\"QR Self-Service\",\"Multi-Branch\",\"Multi-Brand\",\"Custom RBAC\",\"Audit Logs\",\"Priority SLA\"]",
                    IsCustom = true,
                    IsActive = true,
                    DisplayOrder = 3,
                    CreatedAt = nowSeed,
                    UpdatedAt = nowSeed
                }
            };

            foreach (var plan in baselinePlans)
            {
                if (!context.SubscriptionPlans.Any(p => p.PlanKey == plan.PlanKey))
                {
                    context.SubscriptionPlans.Add(plan);
                }
            }
            context.SaveChanges();

            // Seed tenant subscription if empty
            if (!context.TenantSubscriptions.Any())
            {
                var defaultOrg = context.Organizations.FirstOrDefault();
                var growthPlan = context.SubscriptionPlans.FirstOrDefault(p => p.PlanKey == "growth-multi");
                if (defaultOrg != null)
                {
                    context.TenantSubscriptions.Add(new TenantSubscription
                    {
                        OrganizationId = defaultOrg.OrganizationId,
                        SubscriptionPlanId = growthPlan?.SubscriptionPlanId,
                        PlanKey = growthPlan?.PlanKey ?? "growth-multi",
                        PlanName = growthPlan?.PlanName ?? "Growth Multi-Branch",
                        Status = "Active",
                        TrialStatus = "Converted",
                        BranchLimit = growthPlan?.BranchLimit ?? 5,
                        UserLimit = growthPlan?.UserLimit ?? 60,
                        EnabledModulesJson = growthPlan?.EnabledModulesJson,
                        MonthlyPriceInr = growthPlan?.MonthlyPriceInr ?? 4999.00m,
                        CurrentPeriodStart = DateTime.UtcNow.AddMonths(-1),
                        CurrentPeriodEnd = DateTime.UtcNow.AddMonths(1),
                        CreatedAt = DateTime.UtcNow,
                        UpdatedAt = DateTime.UtcNow
                    });
                    context.SaveChanges();
                }
            }
            else
            {
                // Safely populate nullable FK where missing without changing existing subscription fields
                var plansByKey = context.SubscriptionPlans.AsNoTracking().ToDictionary(p => p.PlanKey, p => p.SubscriptionPlanId, StringComparer.OrdinalIgnoreCase);
                var unlinkedSubs = context.TenantSubscriptions.Where(s => s.SubscriptionPlanId == null).ToList();
                foreach (var sub in unlinkedSubs)
                {
                    if (plansByKey.TryGetValue(sub.PlanKey, out long planId))
                    {
                        sub.SubscriptionPlanId = planId;
                    }
                }
                if (unlinkedSubs.Count > 0) context.SaveChanges();
            }

            // Seed SaaS billing invoices if empty
            if (!context.SaasBillingInvoices.Any())
            {
                var defaultOrg = context.Organizations.FirstOrDefault();
                if (defaultOrg != null)
                {
                    context.SaasBillingInvoices.AddRange(
                        new SaasBillingInvoice
                        {
                            OrganizationId = defaultOrg.OrganizationId,
                            InvoiceNumber = "SAAS-2026-0001",
                            PlanName = "Growth Multi-Branch",
                            Amount = 4999.00m,
                            DueDate = DateTime.UtcNow.AddDays(-15),
                            Status = "Paid",
                            PaymentReference = "UPI-9823412354",
                            CreatedAt = DateTime.UtcNow.AddDays(-30),
                            UpdatedAt = DateTime.UtcNow.AddDays(-15)
                        },
                        new SaasBillingInvoice
                        {
                            OrganizationId = defaultOrg.OrganizationId,
                            InvoiceNumber = "SAAS-2026-0002",
                            PlanName = "Growth Multi-Branch",
                            Amount = 4999.00m,
                            DueDate = DateTime.UtcNow.AddDays(15),
                            Status = "Pending",
                            PaymentReference = null,
                            CreatedAt = DateTime.UtcNow,
                            UpdatedAt = DateTime.UtcNow
                        }
                    );
                    context.SaveChanges();
                }
            }

            // Seed restaurant onboarding registrations if empty
            if (!context.RestaurantRegistrations.Any())
            {
                context.RestaurantRegistrations.AddRange(
                    new RestaurantRegistration
                    {
                        OrganizationName = "Symphony Hospitality Group",
                        RestaurantName = "Spice Symphony",
                        BranchName = "Spice Symphony - Indiranagar",
                        OwnerName = "Rajesh Kumar",
                        Email = "rajesh@symphony.com",
                        Phone = "9876501234",
                        PasswordHash = BCrypt.Net.BCrypt.HashPassword("Symphony@2026"),
                        City = "Bengaluru",
                        Address = "100ft Road, HAL 2nd Stage, Indiranagar",
                        Gstin = "29ABCDE1234F1Z5",
                        Status = "PendingApproval",
                        CreatedAt = DateTime.UtcNow.AddHours(-6),
                        UpdatedAt = DateTime.UtcNow.AddHours(-6)
                    },
                    new RestaurantRegistration
                    {
                        OrganizationName = "Darbar Foods Private Limited",
                        RestaurantName = "Biryani Darbar",
                        BranchName = "Biryani Darbar - Koramangala",
                        OwnerName = "Imran Khan",
                        Email = "imran@darbar.com",
                        Phone = "9876505678",
                        PasswordHash = BCrypt.Net.BCrypt.HashPassword("Darbar@2026"),
                        City = "Bengaluru",
                        Address = "80ft Road, 4th Block Koramangala",
                        Gstin = "29FGHIJ5678K1Z2",
                        Status = "PendingApproval",
                        CreatedAt = DateTime.UtcNow.AddHours(-18),
                        UpdatedAt = DateTime.UtcNow.AddHours(-18)
                    },
                    new RestaurantRegistration
                    {
                        OrganizationName = "PIRNAV Default Organization",
                        RestaurantName = "The Rustic Spin",
                        BranchName = "Bhanu Bistro",
                        OwnerName = "Vineetha",
                        Email = "vineethavinni70@gmail.com",
                        Phone = "6304727678",
                        PasswordHash = BCrypt.Net.BCrypt.HashPassword("Admin@123"),
                        City = "Bengaluru",
                        Address = "HSR Layout Sector 2",
                        Gstin = "29AAACH7409R1ZZ",
                        Status = "Approved",
                        ProvisionedOrganizationId = 1,
                        ProvisionedRestaurantId = 1,
                        ProvisionedBranchId = 1,
                        ReviewedAt = DateTime.UtcNow.AddDays(-10),
                        CreatedAt = DateTime.UtcNow.AddDays(-15),
                        UpdatedAt = DateTime.UtcNow.AddDays(-10)
                    }
                );
                context.SaveChanges();
            }

            // Seed support tickets if empty
            if (!context.SupportTickets.Any())
            {
                var defaultOrg = context.Organizations.FirstOrDefault();
                if (defaultOrg != null)
                {
                    var ticket1 = new SupportTicket
                    {
                        OrganizationId = defaultOrg.OrganizationId,
                        TicketNumber = "TICK-1001",
                        Subject = "Custom Subdomain Setup (menu.therusticspin.in)",
                        Priority = "Medium",
                        Status = "Open",
                        Description = "Need guidance routing the restaurant QR digital menu to our branded domain menu.therusticspin.in.",
                        CreatedAt = DateTime.UtcNow.AddDays(-2),
                        UpdatedAt = DateTime.UtcNow.AddDays(-2)
                    };
                    var ticket2 = new SupportTicket
                    {
                        OrganizationId = defaultOrg.OrganizationId,
                        TicketNumber = "TICK-1002",
                        Subject = "KOT Thermal Printer 58mm Compact View",
                        Priority = "High",
                        Status = "In Progress",
                        Description = "Kitchen order ticket text needs formatting optimization for 58mm compact thermal receipt printers.",
                        CreatedAt = DateTime.UtcNow.AddDays(-1),
                        UpdatedAt = DateTime.UtcNow.AddDays(-1)
                    };
                    context.SupportTickets.AddRange(ticket1, ticket2);
                    context.SaveChanges();

                    context.SupportTicketNotes.Add(new SupportTicketNote
                    {
                        SupportTicketId = ticket1.SupportTicketId,
                        AuthorUserId = 7,
                        Note = "Support representative contacted customer regarding DNS CNAME records.",
                        CreatedAt = DateTime.UtcNow.AddDays(-1)
                    });
                    context.SaveChanges();
                }
            }
        }
        catch { }
    }
}
