// Base API URL
const API_URL = 'http://localhost:3000';

// Initial Mock Data
let state = {
    currentUser: null, // object containing user info
    users: [],
    requests: []
};

// Main App Logic
const app = {
    async init() {
        // Load initial state from the server
        await this.loadData();

        // Ensure user is logged out initially
        this.showView('login-view');
    },

    async loadData() {
        try {
            const usersRes = await fetch(`${API_URL}/api/users`);
            if (usersRes.ok) {
                state.users = await usersRes.json();
            }

            const requestsRes = await fetch(`${API_URL}/api/requests`);
            if (requestsRes.ok) {
                state.requests = await requestsRes.json();
            }

            // Sync current user with database to get updated balances
            if (state.currentUser) {
                const updatedUser = state.users.find(u => u.id === state.currentUser.id);
                if (updatedUser) {
                    state.currentUser = updatedUser;
                }
            }
        } catch (err) {
            console.error('Error loading data from server:', err);
        }
    },

    async handleLogin(e) {
        e.preventDefault();
        const userInp = document.getElementById('login-username').value;
        const passInp = document.getElementById('login-password').value;

        try {
            const response = await fetch(`${API_URL}/api/login`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ username: userInp, password: passInp })
            });

            if (response.ok) {
                const user = await response.json();
                document.getElementById('login-error').style.display = 'none';
                document.getElementById('login-form').reset();
                await this.login(user);
            } else {
                const errorData = await response.json();
                document.getElementById('login-error').innerText = errorData.error || 'اسم المستخدم أو كلمة المرور غير صحيحة';
                document.getElementById('login-error').style.display = 'block';
            }
        } catch (err) {
            console.error('Login error:', err);
            document.getElementById('login-error').innerText = 'حدث خطأ في الاتصال بالخادم';
            document.getElementById('login-error').style.display = 'block';
        }
    },

    async login(user) {
        state.currentUser = user;
        await this.loadData(); // ensure fresh data after logging in

        if (user.role === 'employee') {
            document.getElementById('emp-name-display').innerText = user.name;
            this.showView('employee-view');
            this.renderEmployeeDashboard();
        } else if (user.role === 'admin' || user.role === 'hr_admin') {
            document.getElementById('admin-name-display').innerText = user.name;
            document.getElementById('admin-role-display').innerText = user.role === 'admin' ? 'مدير الفرع' : 'مدير الموارد البشرية';
            this.showView('admin-view');
            this.renderAdminDashboard();
        }
    },

    logout() {
        state.currentUser = null;
        this.showView('login-view');
    },

    showView(viewId) {
        document.querySelectorAll('.view').forEach(v => {
            v.classList.remove('active');
            v.classList.add('hidden');
        });
        const target = document.getElementById(viewId);
        target.classList.remove('hidden');
        // Force reflow for animation
        void target.offsetWidth;
        target.classList.add('active');
    },

    // --- Employee Functions ---
    renderEmployeeDashboard() {
        const user = state.currentUser;
        if (!user) return;

        // Update Balances
        document.getElementById('emp-regular-balance').innerText = user.balances.regular;
        document.getElementById('emp-casual-balance').innerText = user.balances.casual;

        // Calculate Permissions used this month
        const currentMonth = new Date().getMonth();
        const usedPerms = state.requests.filter(r =>
            r.userId === user.id &&
            r.category === 'permission' &&
            new Date(r.start).getMonth() === currentMonth &&
            r.status !== 'rejected' &&
            r.status !== 'canceled'
        ).length;
        document.getElementById('emp-perm-used').innerText = usedPerms;

        // Update History List
        const myRequests = state.requests.filter(r => r.userId === user.id).sort((a, b) => b.id - a.id);
        const listContainer = document.getElementById('employee-leave-list');
        listContainer.innerHTML = '';

        if (myRequests.length === 0) {
            listContainer.innerHTML = '<p style="text-align:center; color:var(--text-muted);">لا يوجد طلبات سابقة</p>';
        } else {
            myRequests.forEach(req => {
                listContainer.appendChild(this.createHistoryElement(req));
            });
        }

        // Update Substitute Requests (Where this user is the substitute)
        const subRequests = state.requests.filter(r => r.substituteId === user.id && r.status !== 'canceled');
        const subContainer = document.getElementById('employee-substitute-list');
        subContainer.innerHTML = '';

        if (subRequests.length === 0) {
            subContainer.innerHTML = '<p style="text-align:center; color:var(--text-muted);">لا يوجد طلبات نيابة</p>';
        } else {
            subRequests.forEach(req => {
                subContainer.appendChild(this.createSubstituteElement(req));
            });
        }
    },

    openRequestModal() {
        // Populate substitute dropdown
        const subSelect = document.getElementById('leave-substitute');
        subSelect.innerHTML = '<option value="">بدون</option>';

        state.users.forEach(u => {
            if (u.role === 'employee' && u.id !== state.currentUser.id) {
                const opt = document.createElement('option');
                opt.value = u.id;
                opt.innerText = u.name;
                subSelect.appendChild(opt);
            }
        });

        document.getElementById('request-modal').classList.remove('hidden');
    },

    closeRequestModal() {
        document.getElementById('request-modal').classList.add('hidden');
        document.getElementById('leave-request-form').reset();
    },

    async submitLeaveRequest(e) {
        e.preventDefault();

        const type = document.getElementById('leave-type').value;
        const subId = document.getElementById('leave-substitute').value;
        const start = document.getElementById('leave-start').value;
        const end = document.getElementById('leave-end').value;
        const reason = document.getElementById('leave-reason').value;

        // Calculate days excluding Fridays (5) and Saturdays (6)
        const startDate = new Date(start);
        const endDate = new Date(end);

        if (endDate < startDate) {
            alert('تاريخ النهاية يجب أن يكون بعد تاريخ البداية');
            return;
        }

        let diffDays = 0;
        let currentDate = new Date(startDate);
        while (currentDate <= endDate) {
            const dayOfWeek = currentDate.getDay();
            if (dayOfWeek !== 5 && dayOfWeek !== 6) {
                diffDays++;
            }
            currentDate.setDate(currentDate.getDate() + 1);
        }

        if (diffDays === 0) {
            alert('الفترة المحددة تتضمن أيام عطلات فقط (جمعة أو سبت)!');
            return;
        }

        // Check balance (only for regular and casual)
        if (type === 'regular' || type === 'casual') {
            if (state.currentUser.balances[type] < diffDays) {
                alert('رصيدك لا يكفي لهذا الطلب!');
                return;
            }
        }

        // Determine Type Name
        const typeNames = {
            'regular': 'إجازة اعتيادية',
            'casual': 'إجازة عارضة',
            'sick': 'إجازة مرضية'
        };

        let substituteName = null;
        let substituteStatus = null;
        if (subId) {
            const subUser = state.users.find(u => u.id == subId);
            if (subUser) {
                substituteName = subUser.name;
                substituteStatus = 'pending';
            }
        }

        // Create new request
        const newReq = {
            id: Date.now(),
            userId: state.currentUser.id,
            employeeName: state.currentUser.name,
            type: type,
            category: 'leave',
            typeName: typeNames[type],
            start: start,
            end: end,
            days: diffDays,
            reason: reason,
            status: 'pending',
            substituteId: subId ? parseInt(subId) : null,
            substituteName: substituteName,
            substituteStatus: substituteStatus,
            branchStatus: 'pending',
            hrStatus: 'pending',
            date: new Date().toISOString().split('T')[0]
        };

        try {
            const response = await fetch(`${API_URL}/api/requests`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify(newReq)
            });

            if (response.ok) {
                await this.loadData();
                this.closeRequestModal();
                this.renderEmployeeDashboard();
            } else {
                const errData = await response.json();
                alert(errData.error || 'حدث خطأ أثناء تقديم الطلب');
            }
        } catch (err) {
            console.error('Error submitting leave request:', err);
            alert('حدث خطأ في الاتصال بالخادم');
        }
    },

    openPermissionModal() {
        document.getElementById('permission-modal').classList.remove('hidden');
    },

    closePermissionModal() {
        document.getElementById('permission-modal').classList.add('hidden');
        document.getElementById('permission-request-form').reset();
    },

    async submitPermissionRequest(e) {
        e.preventDefault();

        const type = document.getElementById('perm-type').value;
        const date = document.getElementById('perm-date').value;
        const reason = document.getElementById('perm-reason').value;

        // Check if exceeded 3 permissions this month
        const reqMonth = new Date(date).getMonth();
        const permsThisMonth = state.requests.filter(r =>
            r.userId === state.currentUser.id &&
            r.category === 'permission' &&
            new Date(r.start).getMonth() === reqMonth &&
            r.status !== 'rejected' &&
            r.status !== 'canceled'
        );

        if (permsThisMonth.length >= 3) {
            alert('لقد استنفذت الحد الأقصى للأذونات هذا الشهر (3 أذونات)');
            return;
        }

        const typeNames = {
            'perm_exit': 'إذن خروج (ساعتين)',
            'perm_late': 'إذن تأخير (ساعتين)',
            'perm_leave': 'إذن انصراف (ساعتين)'
        };

        const newReq = {
            id: Date.now(),
            userId: state.currentUser.id,
            employeeName: state.currentUser.name,
            type: type,
            category: 'permission',
            typeName: typeNames[type],
            start: date,
            end: date,
            days: 0,
            reason: reason,
            status: 'pending',
            substituteId: null,
            substituteName: null,
            substituteStatus: null,
            branchStatus: 'pending',
            hrStatus: 'pending',
            date: new Date().toISOString().split('T')[0]
        };

        try {
            const response = await fetch(`${API_URL}/api/requests`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify(newReq)
            });

            if (response.ok) {
                await this.loadData();
                this.closePermissionModal();
                this.renderEmployeeDashboard();
            } else {
                const errData = await response.json();
                alert(errData.error || 'حدث خطأ أثناء تقديم الطلب');
            }
        } catch (err) {
            console.error('Error submitting permission request:', err);
            alert('حدث خطأ في الاتصال بالخادم');
        }
    },

    createHistoryElement(req) {
        const div = document.createElement('div');
        div.className = 'list-item glass-card';

        let statusText = '';
        let statusClass = '';

        if (req.status === 'pending') {
            statusText = 'قيد الانتظار (الإدارة)';
            statusClass = 'status-pending';
        } else if (req.status === 'approved') {
            statusText = 'مقبول';
            statusClass = 'status-approved';
        } else if (req.status === 'rejected') {
            statusText = 'مرفوض';
            statusClass = 'status-rejected';
        } else if (req.status === 'canceled') {
            statusText = 'ملغى';
            statusClass = 'status-rejected';
        }

        let subInfo = '';
        if (req.substituteName) {
            let subStatusText = req.substituteStatus === 'pending' ? 'قيد الانتظار' : (req.substituteStatus === 'approved' ? 'موافق' : 'مرفوض');
            subInfo = `<div style="font-size: 0.8rem; margin-top: 4px; color: var(--warning-color);">القائم بالعمل (${req.substituteName}): ${subStatusText}</div>`;
        }

        let durationText = req.category === 'permission' ? 'ساعتين' : `${req.days} أيام`;

        let branchInfo = '';
        let hrInfo = '';
        if (req.branchStatus && req.branchStatus !== 'pending') {
            branchInfo = `<div style="font-size: 0.8rem; margin-top: 2px;">مدير الفرع: ${req.branchStatus === 'approved' ? 'موافق' : 'مرفوض'}</div>`;
        }
        if (req.hrStatus && req.hrStatus !== 'pending') {
            hrInfo = `<div style="font-size: 0.8rem; margin-top: 2px;">الموارد البشرية: ${req.hrStatus === 'approved' ? 'موافق' : 'مرفوض'}</div>`;
        }

        div.innerHTML = `
            <div class="item-info">
                <span class="item-title">${req.typeName} (${durationText})</span>
                <span class="item-date">${req.category === 'permission' ? req.start : req.start + ' إلى ' + req.end}</span>
                ${subInfo}
                ${branchInfo}
                ${hrInfo}
            </div>
            <div class="item-status ${statusClass}">${statusText}</div>
        `;
        return div;
    },

    createSubstituteElement(req) {
        const div = document.createElement('div');
        div.className = 'list-item glass-card';

        let actionButtons = '';
        if (req.substituteStatus === 'pending') {
            actionButtons = `
                <div class="admin-item-actions">
                    <button class="btn-action btn-approve" onclick="app.updateSubstituteStatus(${req.id}, 'approved')" title="قبول">
                        <i class="fa-solid fa-check"></i>
                    </button>
                    <button class="btn-action btn-reject" onclick="app.updateSubstituteStatus(${req.id}, 'rejected')" title="رفض">
                        <i class="fa-solid fa-xmark"></i>
                    </button>
                </div>
            `;
        } else {
            actionButtons = `<div class="item-status ${req.substituteStatus === 'approved' ? 'status-approved' : 'status-rejected'}">${req.substituteStatus === 'approved' ? 'موافق' : 'مرفوض'}</div>`;
        }

        div.innerHTML = `
            <div class="item-info">
                <span class="item-title">طلب من: ${req.employeeName}</span>
                <span class="item-date">${req.typeName} | ${req.start} إلى ${req.end}</span>
            </div>
            ${actionButtons}
        `;
        return div;
    },

    async updateSubstituteStatus(reqId, newStatus) {
        try {
            const response = await fetch(`${API_URL}/api/requests/${reqId}/substitute`, {
                method: 'PUT',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ substituteStatus: newStatus })
            });

            if (response.ok) {
                await this.loadData();
                this.renderEmployeeDashboard();
            } else {
                alert('حدث خطأ أثناء تحديث حالة القائم بالعمل');
            }
        } catch (err) {
            console.error('Error updating substitute status:', err);
            alert('حدث خطأ في الاتصال بالخادم');
        }
    },

    // --- Admin Functions ---
    renderAdminDashboard() {
        const allRequests = [...state.requests].sort((a, b) => b.id - a.id);
        const userRole = state.currentUser.role;

        let pendingRequests = [];
        if (userRole === 'hr_admin') {
            // HR sees requests pending their approval
            pendingRequests = allRequests.filter(r => r.hrStatus === 'pending' && r.status !== 'canceled');
        } else if (userRole === 'admin') {
            // Branch Manager sees requests approved by HR but pending Branch
            pendingRequests = allRequests.filter(r => r.hrStatus === 'approved' && r.branchStatus === 'pending' && r.status !== 'canceled');
        }

        const pendingCount = pendingRequests.length;

        // Update Count
        document.getElementById('admin-pending-count').innerText = pendingCount;

        // Update List
        const listContainer = document.getElementById('admin-pending-list');
        listContainer.innerHTML = '';

        if (allRequests.length === 0) {
            listContainer.innerHTML = '<p style="text-align:center; color:var(--text-muted);">لا يوجد طلبات حالياً</p>';
            return;
        }

        allRequests.forEach(req => {
            // Only show action buttons if it requires this user's action
            let needsAction = false;
            if (userRole === 'hr_admin' && req.hrStatus === 'pending' && req.status !== 'canceled') needsAction = true;
            if (userRole === 'admin' && req.hrStatus === 'approved' && req.branchStatus === 'pending' && req.status !== 'canceled') needsAction = true;

            listContainer.appendChild(this.createAdminRequestElement(req, needsAction));
        });
    },

    createAdminRequestElement(req, needsAction) {
        const div = document.createElement('div');
        div.className = 'list-item glass-card';

        let subInfo = '';
        if (req.substituteName) {
            let subStatusText = req.substituteStatus === 'pending' ? 'قيد الانتظار' : (req.substituteStatus === 'approved' ? 'موافق' : 'مرفوض');
            subInfo = `<div style="font-size: 0.8rem; margin-top: 4px; color: var(--warning-color);">القائم بالعمل (${req.substituteName}): ${subStatusText}</div>`;
        }

        let branchInfo = '';
        let hrInfo = '';
        if (req.branchStatus !== 'pending') {
            branchInfo = `<div style="font-size: 0.8rem; margin-top: 2px;">مدير الفرع: ${req.branchStatus === 'approved' ? 'موافق' : 'مرفوض'}</div>`;
        }
        if (req.hrStatus !== 'pending') {
            hrInfo = `<div style="font-size: 0.8rem; margin-top: 2px;">الموارد البشرية: ${req.hrStatus === 'approved' ? 'موافق' : 'مرفوض'}</div>`;
        }

        let durationText = req.category === 'permission' ? 'ساعتين' : `${req.days} أيام`;

        let actionButtons = '';
        if (needsAction) {
            actionButtons = `
                <button class="btn-action btn-approve" onclick="app.updateRequestStatus(${req.id}, 'approved')" title="قبول">
                    <i class="fa-solid fa-check"></i>
                </button>
                <button class="btn-action btn-reject" onclick="app.updateRequestStatus(${req.id}, 'rejected')" title="رفض">
                    <i class="fa-solid fa-xmark"></i>
                </button>
            `;
        } else if (req.status === 'approved' && state.currentUser.role === 'admin') {
            // Branch Manager can cancel an approved request
            actionButtons = `
                <button class="btn btn-secondary" onclick="app.cancelRequest(${req.id})" style="font-size: 0.8rem; padding: 4px 8px; color: var(--danger-color); border-color: var(--danger-color);">
                    إلغاء الطلب
                </button>
            `;
        } else {
            let statusText = '';
            if (req.status === 'canceled') statusText = 'ملغى';
            else if (req.status === 'rejected') statusText = 'مرفوض نهائياً';
            else if (req.status === 'approved') statusText = 'مقبول نهائياً';
            else statusText = 'قيد الانتظار';

            actionButtons = `<div class="item-status ${req.status === 'approved' ? 'status-approved' : (req.status === 'pending' ? 'status-pending' : 'status-rejected')}">${statusText}</div>`;
        }

        div.innerHTML = `
            <div class="item-info">
                <span class="item-title">${req.employeeName} - ${req.typeName}</span>
                <span class="item-date">${req.category === 'permission' ? req.start : req.start} | ${durationText}</span>
                <span class="item-date">السبب: ${req.reason}</span>
                ${subInfo}
                ${branchInfo}
                ${hrInfo}
            </div>
            <div class="admin-item-actions" style="align-items: center;">
                ${actionButtons}
            </div>
        `;
        return div;
    },

    async updateRequestStatus(reqId, action) {
        try {
            const response = await fetch(`${API_URL}/api/requests/${reqId}/status`, {
                method: 'PUT',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ action, role: state.currentUser.role })
            });

            if (response.ok) {
                await this.loadData();
                this.renderAdminDashboard();
            } else {
                const errData = await response.json();
                alert(errData.error || 'حدث خطأ أثناء تحديث حالة الطلب');
            }
        } catch (err) {
            console.error('Error updating request status:', err);
            alert('حدث خطأ في الاتصال بالخادم');
        }
    },

    async cancelRequest(reqId) {
        if (!confirm('هل أنت متأكد من إلغاء هذا الطلب وإرجاع الرصيد للموظف؟')) return;

        try {
            const response = await fetch(`${API_URL}/api/requests/${reqId}/cancel`, {
                method: 'PUT'
            });

            if (response.ok) {
                await this.loadData();
                this.renderAdminDashboard();
            } else {
                const errData = await response.json();
                alert(errData.error || 'حدث خطأ أثناء إلغاء الطلب');
            }
        } catch (err) {
            console.error('Error canceling request:', err);
            alert('حدث خطأ في الاتصال بالخادم');
        }
    },

    // --- Employee Management ---
    openEmployeeModal() {
        document.getElementById('employee-modal').classList.remove('hidden');
        this.renderEmployeeList();
    },

    closeEmployeeModal() {
        document.getElementById('employee-modal').classList.add('hidden');
        this.hideUserForm();
    },

    renderEmployeeList() {
        const container = document.getElementById('admin-employee-list');
        container.innerHTML = '';

        const employees = state.users.filter(u => u.role === 'employee');
        if (employees.length === 0) {
            container.innerHTML = '<p style="text-align:center; color:var(--text-muted);">لا يوجد موظفين</p>';
            return;
        }

        employees.forEach(emp => {
            const div = document.createElement('div');
            div.className = 'list-item glass-card';
            div.innerHTML = `
                <div class="item-info">
                    <span class="item-title">${emp.name} (${emp.username})</span>
                    <span class="item-date">
                        اعتيادي: ${emp.balances.regular} | عارضة: ${emp.balances.casual}
                    </span>
                    <span class="item-date" style="font-family: monospace;">Password: ${emp.password}</span>
                </div>
                <div style="display:flex; gap:8px;">
                    <button class="btn btn-secondary" onclick="app.editUser(${emp.id})" style="padding: 6px 12px;">
                        <i class="fa-solid fa-pen"></i>
                    </button>
                    <button class="btn btn-secondary" onclick="app.deleteUser(${emp.id})" style="padding: 6px 12px; color: var(--danger-color); border-color: var(--danger-color);">
                        <i class="fa-solid fa-trash"></i>
                    </button>
                </div>
            `;
            container.appendChild(div);
        });
    },

    showAddUserForm() {
        document.getElementById('user-form').reset();
        document.getElementById('user-id').value = '';
        document.getElementById('user-form-title').innerText = 'موظف جديد';
        document.getElementById('user-form').classList.remove('hidden');
    },

    hideUserForm() {
        document.getElementById('user-form').classList.add('hidden');
        document.getElementById('user-form').reset();
    },

    editUser(userId) {
        const user = state.users.find(u => u.id === userId);
        if (user) {
            document.getElementById('user-id').value = user.id;
            document.getElementById('user-name').value = user.name;
            document.getElementById('user-username').value = user.username;
            document.getElementById('user-password').value = user.password;
            document.getElementById('user-bal-regular').value = user.balances.regular;
            document.getElementById('user-bal-casual').value = user.balances.casual;

            document.getElementById('user-form-title').innerText = 'تعديل بيانات الموظف';
            document.getElementById('user-form').classList.remove('hidden');
        }
    },

    async deleteUser(userId) {
        if (!confirm('هل أنت متأكد من حذف هذا الموظف بالكامل؟')) return;

        try {
            const response = await fetch(`${API_URL}/api/users/${userId}`, {
                method: 'DELETE'
            });

            if (response.ok) {
                await this.loadData();
                this.renderEmployeeList();

                // Update the dashboard to remove deleted user's requests from the UI immediately
                if (state.currentUser.role === 'admin' || state.currentUser.role === 'hr_admin') {
                    this.renderAdminDashboard();
                }
            } else {
                alert('حدث خطأ أثناء حذف الموظف');
            }
        } catch (err) {
            console.error('Error deleting user:', err);
            alert('حدث خطأ في الاتصال بالخادم');
        }
    },

    async saveUser(e) {
        e.preventDefault();

        const id = document.getElementById('user-id').value;
        const name = document.getElementById('user-name').value;
        const username = document.getElementById('user-username').value;
        const password = document.getElementById('user-password').value;
        const balRegular = parseInt(document.getElementById('user-bal-regular').value) || 0;
        const balCasual = parseInt(document.getElementById('user-bal-casual').value) || 0;

        const userData = {
            name,
            username,
            password,
            balances: {
                regular: balRegular,
                casual: balCasual
            }
        };

        try {
            let response;
            if (id) {
                // Edit existing
                userData.id = parseInt(id);
                response = await fetch(`${API_URL}/api/users/${id}`, {
                    method: 'PUT',
                    headers: {
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify(userData)
                });
            } else {
                // Add new
                userData.id = Date.now();
                response = await fetch(`${API_URL}/api/users`, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify(userData)
                });
            }

            if (response.ok) {
                await this.loadData();
                this.hideUserForm();
                this.renderEmployeeList();
            } else {
                const errData = await response.json();
                alert(errData.error || 'حدث خطأ أثناء حفظ بيانات الموظف');
            }
        } catch (err) {
            console.error('Error saving user:', err);
            alert('حدث خطأ في الاتصال بالخادم');
        }
    }
};

// Initialize App
document.addEventListener('DOMContentLoaded', () => {
    app.init();
});
