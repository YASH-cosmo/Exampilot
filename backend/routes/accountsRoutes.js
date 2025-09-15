const express = require('express');
const router = express.Router();
const authMiddleware = require('../middleware/authMiddleware');
const roleMiddleware = require('../middleware/roleMiddleware');
const nodemailer = require('nodemailer');

// Configure email transporter
const transporter = nodemailer.createTransport({
    host: process.env.EMAIL_HOST || 'smtp.gmail.com',
    port: 587,
    secure: false,
    auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASSWORD
    }
});

// Get all teacher-approved forms pending accounts verification
router.get('/forms', authMiddleware, roleMiddleware(['accounts']), (req, res) => {
    const db = req.app.locals.db;
    
    const sql = `
        SELECT f.*, 
               u.name as student_name, 
               u.email as student_email, 
               u.department,
               a.comments as teacher_comments,
               a.approved_at as teacher_approval_date,
               t.name as teacher_name
        FROM forms f
        JOIN users u ON f.student_id = u.user_id
        LEFT JOIN approvals a ON f.form_id = a.form_id AND a.approval_type = 'teacher'
        LEFT JOIN users t ON a.approver_id = t.user_id
        WHERE f.status = 'teacher_approved'
        ORDER BY f.submitted_at ASC
    `;
    
    db.query(sql, (err, results) => {
        if (err) {
            return res.status(500).json({ error: err.message });
        }
        
        res.json(results);
    });
});

// Get specific form with payment details
router.get('/form/:id', authMiddleware, roleMiddleware(['accounts']), (req, res) => {
    const formId = req.params.id;
    const db = req.app.locals.db;
    
    const sql = `
        SELECT f.*, 
               u.name as student_name, 
               u.email as student_email, 
               u.department,
               p.amount,
               p.payment_date,
               p.transaction_id,
               p.verified as payment_verified
        FROM forms f
        JOIN users u ON f.student_id = u.user_id
        LEFT JOIN payments p ON f.form_id = p.form_id
        WHERE f.form_id = ?
    `;
    
    db.query(sql, [formId], (err, results) => {
        if (err) {
            return res.status(500).json({ error: err.message });
        }
        
        if (results.length === 0) {
            return res.status(404).json({ error: 'Form not found' });
        }
        
        res.json(results[0]);
    });
});

// Verify payment and approve form
router.put('/verify/:id', authMiddleware, roleMiddleware(['accounts']), (req, res) => {
    const formId = req.params.id;
    const { amount, transaction_id, comments } = req.body;
    const accountsId = req.user.userId;
    const db = req.app.locals.db;
    
    // Start transaction
    db.beginTransaction(err => {
        if (err) {
            return res.status(500).json({ error: err.message });
        }
        
        // Insert or update payment record
        const paymentSql = `
            INSERT INTO payments (form_id, amount, transaction_id, verified) 
            VALUES (?, ?, ?, true)
            ON DUPLICATE KEY UPDATE 
            amount = VALUES(amount), 
            transaction_id = VALUES(transaction_id), 
            verified = true
        `;
        
        db.query(paymentSql, [formId, amount, transaction_id], (err) => {
            if (err) {
                return db.rollback(() => {
                    res.status(500).json({ error: err.message });
                });
            }
            
            // Update form status to completed
            db.query('UPDATE forms SET status = ? WHERE form_id = ?', ['completed', formId], (err, result) => {
                if (err) {
                    return db.rollback(() => {
                        res.status(500).json({ error: err.message });
                    });
                }
                
                if (result.affectedRows === 0) {
                    return db.rollback(() => {
                        res.status(404).json({ error: 'Form not found' });
                    });
                }
                
                // Insert approval record
                const approvalSql = 'INSERT INTO approvals (form_id, approver_id, approval_type, comments, status) VALUES (?, ?, ?, ?, ?)';
                db.query(approvalSql, [formId, accountsId, 'accounts', comments || '', 'approved'], (err) => {
                    if (err) {
                        return db.rollback(() => {
                            res.status(500).json({ error: err.message });
                        });
                    }
                    
                    // Get student email for notification
                    const emailSql = `
                        SELECT u.email, u.name, f.exam_type, f.semester
                        FROM forms f
                        JOIN users u ON f.student_id = u.user_id
                        WHERE f.form_id = ?
                    `;
                    
                    db.query(emailSql, [formId], (err, results) => {
                        if (err || results.length === 0) {
                            // Don't fail the transaction if email fails
                            db.commit();
                            return res.json({
                                message: 'Form approved successfully (email notification failed)'
                            });
                        }
                        
                        const { email, name, exam_type, semester } = results[0];
                        
                        // Send email notification
                        const mailOptions = {
                            from: process.env.EMAIL_USER,
                            to: email,
                            subject: 'Exam Form Approved - ' + exam_type,
                            html: `
                                <h2>Dear ${name},</h2>
                                <p>Your exam form for <strong>${exam_type} - Semester ${semester}</strong> has been approved.</p>
                                <p>The payment has been verified and your form submission is now complete.</p>
                                <br>
                                <p>Best regards,<br>Examination Department</p>
                            `
                        };
                        
                        transporter.sendMail(mailOptions, (emailErr) => {
                            // Commit transaction regardless of email success
                            db.commit(err => {
                                if (err) {
                                    return db.rollback(() => {
                                        res.status(500).json({ error: err.message });
                                    });
                                }
                                
                                if (emailErr) {
                                    res.json({
                                        message: 'Form approved successfully (email notification failed)',
                                        warning: emailErr.message
                                    });
                                } else {
                                    res.json({
                                        message: 'Form approved and email sent successfully'
                                    });
                                }
                            });
                        });
                    });
                });
            });
        });
    });
});

// Reject form with reason
router.put('/reject/:id', authMiddleware, roleMiddleware(['accounts']), (req, res) => {
    const formId = req.params.id;
    const { comments } = req.body;
    const accountsId = req.user.userId;
    const db = req.app.locals.db;
    
    if (!comments) {
        return res.status(400).json({ error: 'Comments are required when rejecting a form' });
    }
    
    // Start transaction
    db.beginTransaction(err => {
        if (err) {
            return res.status(500).json({ error: err.message });
        }
        
        // Update form status
        db.query('UPDATE forms SET status = ? WHERE form_id = ?', ['accounts_rejected', formId], (err, result) => {
            if (err) {
                return db.rollback(() => {
                    res.status(500).json({ error: err.message });
                });
            }
            
            if (result.affectedRows === 0) {
                return db.rollback(() => {
                    res.status(404).json({ error: 'Form not found' });
                });
            }
            
            // Insert approval record
            const sql = 'INSERT INTO approvals (form_id, approver_id, approval_type, comments, status) VALUES (?, ?, ?, ?, ?)';
            db.query(sql, [formId, accountsId, 'accounts', comments, 'rejected'], (err) => {
                if (err) {
                    return db.rollback(() => {
                        res.status(500).json({ error: err.message });
                    });
                }
                
                // Commit transaction
                db.commit(err => {
                    if (err) {
                        return db.rollback(() => {
                            res.status(500).json({ error: err.message });
                        });
                    }
                    
                    res.json({
                        message: 'Form rejected successfully'
                    });
                });
            });
        });
    });
});

// Generate reports
router.get('/reports', authMiddleware, roleMiddleware(['accounts']), (req, res) => {
    const { start_date, end_date, status, department } = req.query;
    const db = req.app.locals.db;
    
    let sql = `
        SELECT 
            f.form_id,
            f.exam_type,
            f.semester,
            f.status,
            f.submitted_at,
            u.name as student_name,
            u.department,
            p.amount as payment_amount,
            p.verified as payment_verified,
            COUNT(DISTINCT a.approval_id) as approval_count
        FROM forms f
        JOIN users u ON f.student_id = u.user_id
        LEFT JOIN payments p ON f.form_id = p.form_id
        LEFT JOIN approvals a ON f.form_id = a.form_id
        WHERE 1=1
    `;
    
    const params = [];
    
    if (start_date) {
        sql += ' AND f.submitted_at >= ?';
        params.push(start_date);
    }
    
    if (end_date) {
        sql += ' AND f.submitted_at <= ?';
        params.push(end_date);
    }
    
    if (status) {
        sql += ' AND f.status = ?';
        params.push(status);
    }
    
    if (department) {
        sql += ' AND u.department = ?';
        params.push(department);
    }
    
    sql += ' GROUP BY f.form_id ORDER BY f.submitted_at DESC';
    
    db.query(sql, params, (err, results) => {
        if (err) {
            return res.status(500).json({ error: err.message });
        }
        
        // Calculate summary statistics
        const summary = {
            total_forms: results.length,
            completed: results.filter(r => r.status === 'completed').length,
            pending: results.filter(r => r.status === 'pending').length,
            rejected: results.filter(r => r.status.includes('rejected')).length,
            total_revenue: results.reduce((sum, r) => sum + (r.payment_amount || 0), 0)
        };
        
        res.json({
            summary,
            details: results
        });
    });
});

// Get payment statistics
router.get('/payment-stats', authMiddleware, roleMiddleware(['accounts']), (req, res) => {
    const db = req.app.locals.db;
    
    const sql = `
        SELECT 
            COUNT(*) as total_payments,
            SUM(amount) as total_amount,
            AVG(amount) as average_amount,
            COUNT(CASE WHEN verified = true THEN 1 END) as verified_payments,
            COUNT(CASE WHEN verified = false THEN 1 END) as unverified_payments
        FROM payments
        WHERE payment_date >= DATE_SUB(NOW(), INTERVAL 30 DAY)
    `;
    
    db.query(sql, (err, results) => {
        if (err) {
            return res.status(500).json({ error: err.message });
        }
        
        res.json(results[0]);
    });
});

module.exports = router;
