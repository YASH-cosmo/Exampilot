const express = require('express');
const router = express.Router();
const authMiddleware = require('../middleware/authMiddleware');
const roleMiddleware = require('../middleware/roleMiddleware');

// Get all pending forms for teacher's department
router.get('/forms', authMiddleware, roleMiddleware(['teacher']), (req, res) => {
    const db = req.app.locals.db;
    const teacherId = req.user.userId;
    
    // First get teacher's department
    db.query('SELECT department FROM users WHERE user_id = ?', [teacherId], (err, teacherResults) => {
        if (err) {
            return res.status(500).json({ error: err.message });
        }
        
        if (teacherResults.length === 0) {
            return res.status(404).json({ error: 'Teacher not found' });
        }
        
        const department = teacherResults[0].department;
        
        // Get pending forms from students in the same department
        const sql = `
            SELECT f.*, u.name as student_name, u.email as student_email, u.department
            FROM forms f
            JOIN users u ON f.student_id = u.user_id
            WHERE u.department = ? AND f.status = 'pending'
            ORDER BY f.submitted_at ASC
        `;
        
        db.query(sql, [department], (err, results) => {
            if (err) {
                return res.status(500).json({ error: err.message });
            }
            
            res.json(results);
        });
    });
});

// Get specific form details
router.get('/form/:id', authMiddleware, roleMiddleware(['teacher']), (req, res) => {
    const formId = req.params.id;
    const db = req.app.locals.db;
    
    const sql = `
        SELECT f.*, u.name as student_name, u.email as student_email, u.department
        FROM forms f
        JOIN users u ON f.student_id = u.user_id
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

// Approve form
router.put('/approve/:id', authMiddleware, roleMiddleware(['teacher']), (req, res) => {
    const formId = req.params.id;
    const { comments } = req.body;
    const teacherId = req.user.userId;
    const db = req.app.locals.db;
    
    // Start transaction
    db.beginTransaction(err => {
        if (err) {
            return res.status(500).json({ error: err.message });
        }
        
        // Update form status
        db.query('UPDATE forms SET status = ? WHERE form_id = ?', ['teacher_approved', formId], (err, result) => {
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
            db.query(sql, [formId, teacherId, 'teacher', comments || '', 'approved'], (err, result) => {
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
                        message: 'Form approved successfully',
                        approvalId: result.insertId
                    });
                });
            });
        });
    });
});

// Reject form
router.put('/reject/:id', authMiddleware, roleMiddleware(['teacher']), (req, res) => {
    const formId = req.params.id;
    const { comments } = req.body;
    const teacherId = req.user.userId;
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
        db.query('UPDATE forms SET status = ? WHERE form_id = ?', ['teacher_rejected', formId], (err, result) => {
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
            db.query(sql, [formId, teacherId, 'teacher', comments, 'rejected'], (err, result) => {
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
                        message: 'Form rejected successfully',
                        approvalId: result.insertId
                    });
                });
            });
        });
    });
});

// Get approval history by teacher
router.get('/approvals', authMiddleware, roleMiddleware(['teacher']), (req, res) => {
    const teacherId = req.user.userId;
    const db = req.app.locals.db;
    
    const sql = `
        SELECT a.*, f.exam_type, f.semester, u.name as student_name
        FROM approvals a
        JOIN forms f ON a.form_id = f.form_id
        JOIN users u ON f.student_id = u.user_id
        WHERE a.approver_id = ? AND a.approval_type = 'teacher'
        ORDER BY a.approved_at DESC
    `;
    
    db.query(sql, [teacherId], (err, results) => {
        if (err) {
            return res.status(500).json({ error: err.message });
        }
        
        res.json(results);
    });
});

// Bulk approve forms
router.post('/bulk-approve', authMiddleware, roleMiddleware(['teacher']), (req, res) => {
    const { formIds, comments } = req.body;
    const teacherId = req.user.userId;
    const db = req.app.locals.db;
    
    if (!formIds || !Array.isArray(formIds) || formIds.length === 0) {
        return res.status(400).json({ error: 'Form IDs are required' });
    }
    
    const approved = [];
    const failed = [];
    let processed = 0;
    
    formIds.forEach(formId => {
        db.beginTransaction(err => {
            if (err) {
                failed.push({ formId, error: err.message });
                processed++;
                checkComplete();
                return;
            }
            
            // Update form status
            db.query('UPDATE forms SET status = ? WHERE form_id = ?', ['teacher_approved', formId], (err) => {
                if (err) {
                    db.rollback();
                    failed.push({ formId, error: err.message });
                    processed++;
                    checkComplete();
                    return;
                }
                
                // Insert approval record
                const sql = 'INSERT INTO approvals (form_id, approver_id, approval_type, comments, status) VALUES (?, ?, ?, ?, ?)';
                db.query(sql, [formId, teacherId, 'teacher', comments || 'Bulk approved', 'approved'], (err) => {
                    if (err) {
                        db.rollback();
                        failed.push({ formId, error: err.message });
                    } else {
                        db.commit();
                        approved.push(formId);
                    }
                    processed++;
                    checkComplete();
                });
            });
        });
    });
    
    function checkComplete() {
        if (processed === formIds.length) {
            res.json({
                message: 'Bulk approval completed',
                approved,
                failed
            });
        }
    }
});

module.exports = router;
