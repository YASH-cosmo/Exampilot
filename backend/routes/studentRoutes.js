const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const authMiddleware = require('../middleware/authMiddleware');

// Configure multer for file uploads
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, 'uploads/');
    },
    filename: (req, file, cb) => {
        const uniqueName = Date.now() + '-' + Math.round(Math.random() * 1E9) + path.extname(file.originalname);
        cb(null, uniqueName);
    }
});

const upload = multer({ 
    storage: storage,
    limits: {
        fileSize: 5 * 1024 * 1024 // 5MB limit
    },
    fileFilter: (req, file, cb) => {
        const allowedTypes = /jpeg|jpg|png|pdf/;
        const extname = allowedTypes.test(path.extname(file.originalname).toLowerCase());
        const mimetype = allowedTypes.test(file.mimetype);
        
        if (mimetype && extname) {
            return cb(null, true);
        } else {
            cb(new Error('Only .png, .jpg, .jpeg and .pdf files are allowed'));
        }
    }
});

// Get student profile
router.get('/profile', authMiddleware, (req, res) => {
    const userId = req.user.userId;
    const db = req.app.locals.db;
    
    db.query('SELECT user_id, email, name, department, created_at FROM users WHERE user_id = ?', [userId], (err, results) => {
        if (err) {
            return res.status(500).json({ error: err.message });
        }
        
        if (results.length === 0) {
            return res.status(404).json({ error: 'User not found' });
        }
        
        res.json(results[0]);
    });
});

// Submit exam form
router.post('/form', authMiddleware, (req, res) => {
    const { exam_type, semester, subjects, exam_year, exam_month } = req.body;
    const student_id = req.user.userId;
    const db = req.app.locals.db;
    
    const sql = `INSERT INTO forms (student_id, exam_type, semester, subjects, exam_year, exam_month, status) 
                 VALUES (?, ?, ?, ?, ?, ?, 'pending')`;
    
    db.query(sql, [student_id, exam_type, semester, JSON.stringify(subjects), exam_year, exam_month], (err, result) => {
        if (err) {
            return res.status(500).json({ error: err.message });
        }
        
        res.status(201).json({
            message: 'Form submitted successfully',
            formId: result.insertId
        });
    });
});

// Upload documents (form and payment receipt)
router.post('/upload', authMiddleware, upload.fields([
    { name: 'examForm', maxCount: 1 },
    { name: 'paymentReceipt', maxCount: 1 }
]), (req, res) => {
    const { formId } = req.body;
    const db = req.app.locals.db;
    
    if (!req.files || !req.files.examForm || !req.files.paymentReceipt) {
        return res.status(400).json({ error: 'Both exam form and payment receipt are required' });
    }
    
    const examFormPath = req.files.examForm[0].filename;
    const paymentReceiptPath = req.files.paymentReceipt[0].filename;
    
    // Update form with file paths
    const sql = 'UPDATE forms SET form_document = ?, payment_receipt = ? WHERE form_id = ? AND student_id = ?';
    db.query(sql, [examFormPath, paymentReceiptPath, formId, req.user.userId], (err, result) => {
        if (err) {
            return res.status(500).json({ error: err.message });
        }
        
        if (result.affectedRows === 0) {
            return res.status(404).json({ error: 'Form not found or unauthorized' });
        }
        
        res.json({
            message: 'Documents uploaded successfully',
            files: {
                examForm: examFormPath,
                paymentReceipt: paymentReceiptPath
            }
        });
    });
});

// Check form status
router.get('/status', authMiddleware, (req, res) => {
    const student_id = req.user.userId;
    const db = req.app.locals.db;
    
    const sql = `
        SELECT f.*, 
               a.comments as teacher_comments,
               a.approved_at as teacher_approval_date,
               acc.comments as accounts_comments,
               acc.approved_at as final_approval_date
        FROM forms f
        LEFT JOIN approvals a ON f.form_id = a.form_id AND a.approval_type = 'teacher'
        LEFT JOIN approvals acc ON f.form_id = acc.form_id AND acc.approval_type = 'accounts'
        WHERE f.student_id = ?
        ORDER BY f.submitted_at DESC
    `;
    
    db.query(sql, [student_id], (err, results) => {
        if (err) {
            return res.status(500).json({ error: err.message });
        }
        
        res.json(results);
    });
});

// Get specific form details
router.get('/form/:id', authMiddleware, (req, res) => {
    const formId = req.params.id;
    const student_id = req.user.userId;
    const db = req.app.locals.db;
    
    const sql = 'SELECT * FROM forms WHERE form_id = ? AND student_id = ?';
    db.query(sql, [formId, student_id], (err, results) => {
        if (err) {
            return res.status(500).json({ error: err.message });
        }
        
        if (results.length === 0) {
            return res.status(404).json({ error: 'Form not found' });
        }
        
        res.json(results[0]);
    });
});

// Get all forms for a student
router.get('/forms', authMiddleware, (req, res) => {
    const student_id = req.user.userId;
    const db = req.app.locals.db;
    
    const sql = 'SELECT * FROM forms WHERE student_id = ? ORDER BY submitted_at DESC';
    db.query(sql, [student_id], (err, results) => {
        if (err) {
            return res.status(500).json({ error: err.message });
        }
        
        res.json(results);
    });
});

module.exports = router;
