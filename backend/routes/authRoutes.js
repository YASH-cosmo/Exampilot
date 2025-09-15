const express = require('express');
const router = express.Router();
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');

// Register new user
router.post('/register', async (req, res) => {
    const { email, password, name, role, department } = req.body;
    const db = req.app.locals.db;
    
    try {
        // Check if email ends with college domain
        if (!email.endsWith('@college.edu')) {
            return res.status(400).json({
                error: 'Please use your official college email address'
            });
        }
        
        // Check if user already exists
        db.query('SELECT * FROM users WHERE email = ?', [email], async (err, results) => {
            if (err) {
                return res.status(500).json({ error: err.message });
            }
            
            if (results.length > 0) {
                return res.status(400).json({ error: 'User already exists' });
            }
            
            // Hash password
            const hashedPassword = await bcrypt.hash(password, 10);
            
            // Insert new user
            const sql = 'INSERT INTO users (email, password, name, role, department) VALUES (?, ?, ?, ?, ?)';
            db.query(sql, [email, hashedPassword, name, role || 'student', department], (err, result) => {
                if (err) {
                    return res.status(500).json({ error: err.message });
                }
                
                res.status(201).json({
                    message: 'User registered successfully',
                    userId: result.insertId
                });
            });
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Login user
router.post('/login', (req, res) => {
    const { email, password } = req.body;
    const db = req.app.locals.db;
    
    // Find user
    db.query('SELECT * FROM users WHERE email = ?', [email], async (err, results) => {
        if (err) {
            return res.status(500).json({ error: err.message });
        }
        
        if (results.length === 0) {
            return res.status(401).json({ error: 'Invalid credentials' });
        }
        
        const user = results[0];
        
        // Check password
        const isValidPassword = await bcrypt.compare(password, user.password);
        if (!isValidPassword) {
            return res.status(401).json({ error: 'Invalid credentials' });
        }
        
        // Generate JWT token
        const token = jwt.sign(
            { 
                userId: user.user_id, 
                email: user.email, 
                role: user.role 
            },
            process.env.JWT_SECRET || 'secret_key',
            { expiresIn: '24h' }
        );
        
        res.json({
            message: 'Login successful',
            token,
            user: {
                userId: user.user_id,
                email: user.email,
                name: user.name,
                role: user.role,
                department: user.department
            }
        });
    });
});

// Logout user
router.post('/logout', (req, res) => {
    // In a real application, you might want to blacklist the token
    res.json({ message: 'Logout successful' });
});

// Verify token
router.get('/verify', (req, res) => {
    const token = req.headers.authorization?.split(' ')[1];
    
    if (!token) {
        return res.status(401).json({ error: 'No token provided' });
    }
    
    try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET || 'secret_key');
        res.json({ valid: true, user: decoded });
    } catch (error) {
        res.status(401).json({ error: 'Invalid token' });
    }
});

module.exports = router;
