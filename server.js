
require("dotenv").config();

const express = require("express");
const { MongoClient, ObjectId } = require("mongodb");
const bcrypt = require("bcryptjs");
const session = require("express-session");
const MongoStore = require("connect-mongo").default;
const path = require("path");

const app = express();
const client = new MongoClient(process.env.MONGODB_URI);

app.use(express.json());
app.use(express.static(__dirname));
app.set("trust proxy", 1);

async function startServer() {
    await client.connect();

    console.log("MongoDB connected successfully!");

    const db = client.db("taskManager");
    const users = db.collection("users");
    const tasks = db.collection("tasks");

    await users.createIndex({ email: 1 }, { unique: true });
    await tasks.createIndex({ userId: 1 });

    app.use(session({
        secret: process.env.SESSION_SECRET,
        resave: false,
        saveUninitialized: false,
        store: MongoStore.create({
            client,
            dbName: "taskManager"
        }),
        cookie: {
            httpOnly: true,
            secure: process.env.NODE_ENV === "production",
            sameSite: "lax",
            maxAge: 24 * 60 * 60 * 1000
        }
    }));

    function requireLogin(req, res, next) {
        if (!req.session.userId) {
            return res.status(401).json({
                message: "Please log in first."
            });
        }
        next();
    }

    // Register
    app.post("/api/register", async (req, res) => {
        try {
            const { name, email, password } = req.body;

            if (!name?.trim() || !email?.trim() || !password) {
                return res.status(400).json({
                    message: "Please fill in all fields."
                });
            }

            if (password.length < 8) {
                return res.status(400).json({
                    message: "Password must be at least 8 characters."
                });
            }

            const normalizedEmail = email.trim().toLowerCase();

            const existingUser = await users.findOne({
                email: normalizedEmail
            });

            if (existingUser) {
                return res.status(409).json({
                    message: "Email already registered."
                });
            }

            const hashedPassword = await bcrypt.hash(password, 12);

            const result = await users.insertOne({
                name: name.trim(),
                email: normalizedEmail,
                password: hashedPassword
            });

            req.session.userId = result.insertedId.toString();

            res.status(201).json({
                message: "Registration successful!"
            });

        } catch (error) {
            console.error(error);
            res.status(500).json({
                message: "Registration failed."
            });
        }
    });

    // Login
    app.post("/api/login", async (req, res) => {
        try {
            const { email, password } = req.body;

            if (!email || !password) {
                return res.status(400).json({
                    message: "Enter your email and password."
                });
            }

            const user = await users.findOne({
                email: email.trim().toLowerCase()
            });

            if (!user || !(await bcrypt.compare(password, user.password))) {
                return res.status(401).json({
                    message: "Invalid email or password."
                });
            }

            req.session.userId = user._id.toString();

            res.json({ message: "Login successful!" });

        } catch (error) {
            console.error(error);
            res.status(500).json({
                message: "Login failed."
            });
        }
    });

    // Current user
    app.get("/api/me", requireLogin, async (req, res) => {
        const user = await users.findOne(
            { _id: new ObjectId(req.session.userId) },
            { projection: { password: 0 } }
        );

        if (!user) {
            return res.status(401).json({
                message: "User not found."
            });
        }

        res.json({ user });
    });

    // Logout
    app.post("/api/logout", (req, res) => {
        req.session.destroy(error => {
            if (error) {
                return res.status(500).json({
                    message: "Logout failed."
                });
            }

            res.clearCookie("connect.sid");
            res.json({ message: "Logged out successfully." });
        });
    });

    // Get tasks belonging to logged-in user
    app.get("/api/tasks", requireLogin, async (req, res) => {
        const userId = new ObjectId(req.session.userId);

        const userTasks = await tasks.find({ userId })
            .sort({ createdAt: -1 })
            .toArray();

        res.json(userTasks);
    });

    // Create task
    app.post("/api/tasks", requireLogin, async (req, res) => {
        const { title, dueDate } = req.body;

        if (!title?.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(dueDate || "")) {
            return res.status(400).json({
                message: "Enter a task title and valid due date."
            });
        }

        const result = await tasks.insertOne({
            userId: new ObjectId(req.session.userId),
            title: title.trim(),
            dueDate,
            completed: false,
            createdAt: new Date()
        });

        res.status(201).json({
            message: "Task created!",
            taskId: result.insertedId
        });
    });

    // Update task
    app.put("/api/tasks/:id", requireLogin, async (req, res) => {
        const { id } = req.params;

        if (!ObjectId.isValid(id)) {
            return res.status(400).json({
                message: "Invalid task ID."
            });
        }

        const changes = {};

        if (typeof req.body.title === "string" && req.body.title.trim()) {
            changes.title = req.body.title.trim();
        }

        if (typeof req.body.dueDate === "string" &&
            /^\d{4}-\d{2}-\d{2}$/.test(req.body.dueDate)) {
            changes.dueDate = req.body.dueDate;
        }

        if (typeof req.body.completed === "boolean") {
            changes.completed = req.body.completed;
        }

        if (Object.keys(changes).length === 0) {
            return res.status(400).json({
                message: "No valid changes provided."
            });
        }

        const result = await tasks.updateOne(
            {
                _id: new ObjectId(id),
                userId: new ObjectId(req.session.userId)
            },
            { $set: changes }
        );

        if (!result.matchedCount) {
            return res.status(404).json({
                message: "Task not found."
            });
        }

        res.json({ message: "Task updated!" });
    });

    // Delete task
    app.delete("/api/tasks/:id", requireLogin, async (req, res) => {
        if (!ObjectId.isValid(req.params.id)) {
            return res.status(400).json({
                message: "Invalid task ID."
            });
        }

        const result = await tasks.deleteOne({
            _id: new ObjectId(req.params.id),
            userId: new ObjectId(req.session.userId)
        });

        if (!result.deletedCount) {
            return res.status(404).json({
                message: "Task not found."
            });
        }

        res.json({ message: "Task deleted!" });
    });

    const PORT = process.env.PORT || 3000;

    app.listen(PORT, "0.0.0.0", () => {
        console.log(`TaskFlow running on port ${PORT}`);
    });
}

startServer().catch(error => {
    console.error("Server startup failed:", error.message);
    process.exit(1);
});
