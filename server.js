const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const cors = require('cors');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname)));

// Connect to SQLite Database
const dbPath = path.join(__dirname, 'database.db');
const db = new sqlite3.Database(dbPath, (err) => {
    if (err) {
        console.error('Error connecting to the database:', err.message);
    } else {
        console.log('Connected to the SQLite database.');
        initializeDatabase();
    }
});

// Create tables and seed data if empty
function initializeDatabase() {
    db.serialize(() => {
        // 1. Users Table
        db.run(`CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY,
            username TEXT UNIQUE,
            password TEXT,
            role TEXT,
            name TEXT,
            balance_regular INTEGER,
            balance_casual INTEGER
        )`);

        // 2. Requests Table
        db.run(`CREATE TABLE IF NOT EXISTS requests (
            id INTEGER PRIMARY KEY,
            userId INTEGER,
            employeeName TEXT,
            type TEXT,
            category TEXT,
            typeName TEXT,
            start TEXT,
            end TEXT,
            days INTEGER,
            reason TEXT,
            status TEXT,
            substituteId INTEGER,
            substituteName TEXT,
            substituteStatus TEXT,
            branchStatus TEXT,
            hrStatus TEXT,
            date TEXT,
            FOREIGN KEY (userId) REFERENCES users(id)
        )`);

        // Seed initial users if none exist
        db.get("SELECT COUNT(*) as count FROM users", (err, row) => {
            if (row && row.count === 0) {
                const stmt = db.prepare(`INSERT INTO users (id, username, password, role, name, balance_regular, balance_casual) VALUES (?, ?, ?, ?, ?, ?, ?)`);
                
                stmt.run(1, 'ahmed', '8080', 'admin', 'مدير الموارد البشرية (احمد)', 0, 0);
                stmt.run(4, 'hoda', '5050', 'hr_admin', 'مديرة الفرع', 0, 0);
                stmt.run(2, 'emp1', '123', 'employee', 'أحمد محمد', 21, 7);
                stmt.run(3, 'emp2', '123', 'employee', 'سارة خالد', 21, 7);
                
                stmt.finalize();
                console.log('Seeded initial users into database.');
            }
        });

        // Seed initial request if none exist
        db.get("SELECT COUNT(*) as count FROM requests", (err, row) => {
            if (row && row.count === 0) {
                db.run(`INSERT INTO requests (
                    id, userId, employeeName, type, category, typeName, start, end, days, reason, 
                    status, substituteId, substituteName, substituteStatus, branchStatus, hrStatus, date
                ) VALUES (
                    ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
                )`, 
                1, 2, 'أحمد محمد', 'regular', 'leave', 'إجازة اعتيادية', '2026-06-01', '2026-06-05', 5, 'السفر لقضاء العطلة',
                'approved', 3, 'سارة خالد', 'approved', 'approved', 'approved', '2026-05-10');
                
                console.log('Seeded initial request into database.');
            }
        });
    });
}

// Helper to get formatted user object
function mapUserRow(row) {
    if (!row) return null;
    return {
        id: row.id,
        username: row.username,
        password: row.password,
        role: row.role,
        name: row.name,
        balances: {
            regular: row.balance_regular,
            casual: row.balance_casual
        }
    };
}

// API Routes

// 1. Auth Endpoint
app.post('/api/login', (req, res) => {
    const { username, password } = req.body;
    db.get("SELECT * FROM users WHERE username = ? AND password = ?", [username, password], (err, row) => {
        if (err) {
            return res.status(500).json({ error: err.message });
        }
        if (row) {
            res.json(mapUserRow(row));
        } else {
            res.status(401).json({ error: 'اسم المستخدم أو كلمة المرور غير صحيحة' });
        }
    });
});

// 2. Users CRUD
app.get('/api/users', (req, res) => {
    db.all("SELECT * FROM users", [], (err, rows) => {
        if (err) {
            return res.status(500).json({ error: err.message });
        }
        const mappedUsers = rows.map(mapUserRow);
        res.json(mappedUsers);
    });
});

app.post('/api/users', (req, res) => {
    const { id, name, username, password, balances } = req.body;
    const userId = id || Date.now();
    const balanceRegular = balances ? balances.regular : 21;
    const balanceCasual = balances ? balances.casual : 7;
    
    db.run(
        `INSERT INTO users (id, username, password, role, name, balance_regular, balance_casual) 
         VALUES (?, ?, ?, 'employee', ?, ?, ?)`,
        [userId, username, password, name, balanceRegular, balanceCasual],
        function (err) {
            if (err) {
                if (err.message.includes('UNIQUE')) {
                    return res.status(400).json({ error: 'اسم المستخدم موجود مسبقاً!' });
                }
                return res.status(500).json({ error: err.message });
            }
            res.status(201).json({ id: userId, name, username, password, role: 'employee', balances: { regular: balanceRegular, casual: balanceCasual } });
        }
    );
});

app.put('/api/users/:id', (req, res) => {
    const userId = req.params.id;
    const { name, username, password, balances } = req.body;
    const balanceRegular = balances ? balances.regular : 21;
    const balanceCasual = balances ? balances.casual : 7;

    db.run(
        `UPDATE users 
         SET name = ?, username = ?, password = ?, balance_regular = ?, balance_casual = ? 
         WHERE id = ?`,
        [name, username, password, balanceRegular, balanceCasual, userId],
        function (err) {
            if (err) {
                if (err.message.includes('UNIQUE')) {
                    return res.status(400).json({ error: 'اسم المستخدم موجود مسبقاً!' });
                }
                return res.status(500).json({ error: err.message });
            }
            res.json({ message: 'تم تحديث بيانات الموظف بنجاح' });
        }
    );
});

app.delete('/api/users/:id', (req, res) => {
    const userId = req.params.id;
    
    db.serialize(() => {
        // Delete user
        db.run("DELETE FROM users WHERE id = ?", [userId]);
        // Delete requests made by this user
        db.run("DELETE FROM requests WHERE userId = ?", [userId]);
        // Clear substitute from requests where they were substitute
        db.run(
            `UPDATE requests 
             SET substituteId = NULL, substituteName = NULL, substituteStatus = NULL 
             WHERE substituteId = ?`, 
            [userId]
        );
        
        res.json({ message: 'تم حذف الموظف وكل الطلبات المتعلقة به' });
    });
});

// 3. Requests Endpoints
app.get('/api/requests', (req, res) => {
    db.all("SELECT * FROM requests", [], (err, rows) => {
        if (err) {
            return res.status(500).json({ error: err.message });
        }
        res.json(rows);
    });
});

app.post('/api/requests', (req, res) => {
    const {
        id, userId, employeeName, type, category, typeName, start, end, days, reason,
        status, substituteId, substituteName, substituteStatus, branchStatus, hrStatus, date
    } = req.body;

    db.run(
        `INSERT INTO requests (
            id, userId, employeeName, type, category, typeName, start, end, days, reason, 
            status, substituteId, substituteName, substituteStatus, branchStatus, hrStatus, date
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
            id || Date.now(), userId, employeeName, type, category, typeName, start, end, days, reason,
            status, substituteId, substituteName, substituteStatus, branchStatus, hrStatus, date
        ],
        function (err) {
            if (err) {
                return res.status(500).json({ error: err.message });
            }
            res.status(201).json({ message: 'تم تقديم الطلب بنجاح' });
        }
    );
});

// Update substitute status
app.put('/api/requests/:id/substitute', (req, res) => {
    const reqId = req.params.id;
    const { substituteStatus } = req.body;

    db.run(
        "UPDATE requests SET substituteStatus = ? WHERE id = ?",
        [substituteStatus, reqId],
        function (err) {
            if (err) {
                return res.status(500).json({ error: err.message });
            }
            res.json({ message: 'تم تحديث حالة القائم بالعمل' });
        }
    );
});

// Update request status (HR/Admin approvals)
app.put('/api/requests/:id/status', (req, res) => {
    const reqId = req.params.id;
    const { action, role } = req.body;

    db.get("SELECT * FROM requests WHERE id = ?", [reqId], (err, requestRow) => {
        if (err) {
            return res.status(500).json({ error: err.message });
        }
        if (!requestRow) {
            return res.status(404).json({ error: 'الطلب غير موجود' });
        }

        let newStatus = requestRow.status;
        let newHrStatus = requestRow.hrStatus;
        let newBranchStatus = requestRow.branchStatus;

        if (action === 'rejected') {
            newStatus = 'rejected';
            if (role === 'admin') newBranchStatus = 'rejected';
            if (role === 'hr_admin') newHrStatus = 'rejected';
            
            db.run(
                "UPDATE requests SET status = ?, hrStatus = ?, branchStatus = ? WHERE id = ?",
                [newStatus, newHrStatus, newBranchStatus, reqId],
                function (updateErr) {
                    if (updateErr) return res.status(500).json({ error: updateErr.message });
                    res.json({ message: 'تم رفض الطلب' });
                }
            );
        } else if (action === 'approved') {
            if (role === 'hr_admin') {
                newHrStatus = 'approved';
                db.run(
                    "UPDATE requests SET hrStatus = ? WHERE id = ?",
                    [newHrStatus, reqId],
                    function (updateErr) {
                        if (updateErr) return res.status(500).json({ error: updateErr.message });
                        res.json({ message: 'تمت موافقة الموارد البشرية، بانتظار موافقة مدير الفرع' });
                    }
                );
            } else if (role === 'admin') {
                newBranchStatus = 'approved';
                newStatus = 'approved'; // Final Approval

                db.serialize(() => {
                    // Update Request Status
                    db.run(
                        "UPDATE requests SET status = ?, branchStatus = ? WHERE id = ?",
                        [newStatus, newBranchStatus, reqId]
                    );

                    // Deduct balance if it is regular or casual
                    if (requestRow.type === 'regular' || requestRow.type === 'casual') {
                        const balanceField = requestRow.type === 'regular' ? 'balance_regular' : 'balance_casual';
                        db.run(
                            `UPDATE users SET ${balanceField} = ${balanceField} - ? WHERE id = ?`,
                            [requestRow.days, requestRow.userId]
                        );
                    }
                    
                    res.json({ message: 'تمت الموافقة النهائية وخصم الرصيد بنجاح' });
                });
            }
        }
    });
});

// Cancel approved request
app.put('/api/requests/:id/cancel', (req, res) => {
    const reqId = req.params.id;

    db.get("SELECT * FROM requests WHERE id = ?", [reqId], (err, requestRow) => {
        if (err) {
            return res.status(500).json({ error: err.message });
        }
        if (!requestRow) {
            return res.status(404).json({ error: 'الطلب غير موجود' });
        }
        if (requestRow.status !== 'approved') {
            return res.status(400).json({ error: 'يمكن إلغاء الطلبات المقبولة فقط' });
        }

        db.serialize(() => {
            // Update Status to canceled
            db.run("UPDATE requests SET status = 'canceled' WHERE id = ?", [reqId]);

            // Refund balance if regular or casual
            if (requestRow.type === 'regular' || requestRow.type === 'casual') {
                const balanceField = requestRow.type === 'regular' ? 'balance_regular' : 'balance_casual';
                db.run(
                    `UPDATE users SET ${balanceField} = ${balanceField} + ? WHERE id = ?`,
                    [requestRow.days, requestRow.userId]
                );
            }

            res.json({ message: 'تم إلغاء الطلب وإرجاع الرصيد للموظف بنجاح' });
        });
    });
});

// Catch-all route to serve index.html for single page app
app.get('*', (req, res) => {
    res.sendFile(path.join(__dirname, 'index.html'));
});

// Start Server
app.listen(PORT, () => {
    console.log(`Server is running at http://localhost:${PORT}`);
});
