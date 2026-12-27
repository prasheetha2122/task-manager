
const authSection = document.getElementById("auth-section");
const dashboard = document.getElementById("dashboard");

const loginTab = document.getElementById("login-tab");
const registerTab = document.getElementById("register-tab");
const authForm = document.getElementById("auth-form");

const nameInput = document.getElementById("name");
const emailInput = document.getElementById("email");
const passwordInput = document.getElementById("password");

const authSubmit = document.getElementById("auth-submit");
const authMessage = document.getElementById("auth-message");

const welcomeMessage = document.getElementById("welcome-message");
const taskForm = document.getElementById("task-form");
const taskTitle = document.getElementById("task-title");
const taskDate = document.getElementById("task-date");
const taskList = document.getElementById("task-list");
const taskMessage = document.getElementById("task-message");

const logoutBtn = document.getElementById("logout-btn");

let authMode = "login";
let currentFilter = "all";
let tasks = [];

// Switch between login and registration
loginTab.addEventListener("click", () => {
    authMode = "login";
    nameInput.hidden = true;
    nameInput.required = false;
    authSubmit.textContent = "Login";
    loginTab.classList.add("active");
    registerTab.classList.remove("active");
    authMessage.textContent = "";
});

registerTab.addEventListener("click", () => {
    authMode = "register";
    nameInput.hidden = false;
    nameInput.required = true;
    authSubmit.textContent = "Register";
    registerTab.classList.add("active");
    loginTab.classList.remove("active");
    authMessage.textContent = "";
});

// Communicate with the backend
async function apiRequest(url, options = {}) {
    const response = await fetch(url, {
        credentials: "same-origin",
        ...options,
        headers: {
            "Content-Type": "application/json",
            ...options.headers
        }
    });

    const data = await response.json();

    if (!response.ok) {
        throw new Error(data.message || "Something went wrong.");
    }

    return data;
}

// Login and registration
authForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    authMessage.textContent = "Please wait...";

    try {
        const endpoint = authMode === "register"
            ? "/api/register"
            : "/api/login";

        const body = {
            email: emailInput.value,
            password: passwordInput.value
        };

        if (authMode === "register") {
            body.name = nameInput.value;
        }

        const data = await apiRequest(endpoint, {
            method: "POST",
            body: JSON.stringify(body)
        });

        authMessage.textContent = data.message;
        authForm.reset();

        await loadDashboard();

    } catch (error) {
        authMessage.textContent = error.message;
    }
});

// Load the dashboard
async function loadDashboard() {
    try {
        const data = await apiRequest("/api/me");

        authSection.hidden = true;
        dashboard.hidden = false;

        welcomeMessage.textContent = `Welcome, ${data.user.name}!`;

        await loadTasks();

    } catch (error) {
        authSection.hidden = false;
        dashboard.hidden = true;
    }
}

// Get tasks from database
async function loadTasks() {
    try {
        tasks = await apiRequest("/api/tasks");
        renderTasks();
    } catch (error) {
        taskMessage.textContent = error.message;
    }
}

// Display tasks
function renderTasks() {
    taskList.innerHTML = "";

    const filteredTasks = tasks.filter(task => {
        if (currentFilter === "pending") return !task.completed;
        if (currentFilter === "completed") return task.completed;
        return true;
    });

    if (filteredTasks.length === 0) {
        taskList.textContent = "No tasks found. Add a new task!";
        return;
    }

    filteredTasks.forEach(task => {
        const card = document.createElement("div");
        card.className = task.completed
            ? "task-card completed"
            : "task-card";

        const details = document.createElement("div");

        const title = document.createElement("h3");
        title.textContent = task.title;

        const date = document.createElement("p");
        date.textContent = `Due date: ${task.dueDate}`;

        details.append(title, date);

        const actions = document.createElement("div");
        actions.className = "task-actions";

        const completeBtn = document.createElement("button");
        completeBtn.textContent = task.completed ? "Undo" : "Complete";
        completeBtn.addEventListener("click", () =>
            updateTask(task._id, { completed: !task.completed })
        );

        const editBtn = document.createElement("button");
        editBtn.textContent = "Edit";
        editBtn.className = "edit-btn";
        editBtn.addEventListener("click", () => editTask(task));

        const deleteBtn = document.createElement("button");
        deleteBtn.textContent = "Delete";
        deleteBtn.className = "delete-btn";
        deleteBtn.addEventListener("click", () => deleteTask(task._id));

        actions.append(completeBtn, editBtn, deleteBtn);
        card.append(details, actions);
        taskList.appendChild(card);
    });
}

// Add a new task
taskForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    try {
        await apiRequest("/api/tasks", {
            method: "POST",
            body: JSON.stringify({
                title: taskTitle.value.trim(),
                dueDate: taskDate.value
            })
        });

        taskForm.reset();
        taskMessage.textContent = "Task added successfully!";

        await loadTasks();

    } catch (error) {
        taskMessage.textContent = error.message;
    }
});

// Edit a task
async function editTask(task) {
    const newTitle = prompt("Edit task title:", task.title);

    if (newTitle === null || !newTitle.trim()) return;

    const newDate = prompt("Edit due date (YYYY-MM-DD):", task.dueDate);

    if (newDate === null) return;

    try {
        await updateTask(task._id, {
            title: newTitle.trim(),
            dueDate: newDate
        });
    } catch (error) {
        taskMessage.textContent = error.message;
    }
}

// Update a task
async function updateTask(id, changes) {
    try {
        await apiRequest(`/api/tasks/${id}`, {
            method: "PUT",
            body: JSON.stringify(changes)
        });

        await loadTasks();

    } catch (error) {
        taskMessage.textContent = error.message;
    }
}

// Delete a task
async function deleteTask(id) {
    if (!confirm("Are you sure you want to delete this task?")) return;

    try {
        await apiRequest(`/api/tasks/${id}`, {
            method: "DELETE"
        });

        await loadTasks();

    } catch (error) {
        taskMessage.textContent = error.message;
    }
}

// Filter tasks
document.querySelectorAll(".filter-btn").forEach(button => {
    button.addEventListener("click", () => {
        currentFilter = button.dataset.filter;

        document.querySelectorAll(".filter-btn").forEach(btn =>
            btn.classList.remove("active")
        );

        button.classList.add("active");
        renderTasks();
    });
});

// Logout
logoutBtn.addEventListener("click", async () => {
    try {
        await apiRequest("/api/logout", {
            method: "POST"
        });

        tasks = [];
        dashboard.hidden = true;
        authSection.hidden = false;
        authMessage.textContent = "Logged out successfully!";

    } catch (error) {
        taskMessage.textContent = error.message;
    }
});

// Check whether a user is already logged in
loadDashboard();
