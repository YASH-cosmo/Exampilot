-- Create database
CREATE DATABASE IF NOT EXISTS exam_portal;
USE exam_portal;

-- Users table (for students, teachers, and accounts staff)
CREATE TABLE IF NOT EXISTS users (
    user_id INT AUTO_INCREMENT PRIMARY KEY,
    email VARCHAR(255) UNIQUE NOT NULL,
    password VARCHAR(255) NOT NULL,
    name VARCHAR(100) NOT NULL,
    role ENUM('student', 'teacher', 'accounts') DEFAULT 'student',
    department VARCHAR(100),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_email (email),
    INDEX idx_role (role)
);

-- Forms table (exam form submissions)
CREATE TABLE IF NOT EXISTS forms (
    form_id INT AUTO_INCREMENT PRIMARY KEY,
    student_id INT NOT NULL,
    exam_type VARCHAR(50) NOT NULL,
    semester INT NOT NULL,
    subjects TEXT,
    exam_year INT,
    exam_month VARCHAR(20),
    form_document VARCHAR(255),
    payment_receipt VARCHAR(255),
    status ENUM('pending', 'teacher_approved', 'teacher_rejected', 'accounts_rejected', 'completed') DEFAULT 'pending',
    submitted_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (student_id) REFERENCES users(user_id) ON DELETE CASCADE,
    INDEX idx_student (student_id),
    INDEX idx_status (status),
    INDEX idx_submitted (submitted_at)
);

-- Approvals table (tracking approval workflow)
CREATE TABLE IF NOT EXISTS approvals (
    approval_id INT AUTO_INCREMENT PRIMARY KEY,
    form_id INT NOT NULL,
    approver_id INT NOT NULL,
    approval_type ENUM('teacher', 'accounts') NOT NULL,
    status ENUM('approved', 'rejected') NOT NULL,
    comments TEXT,
    approved_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (form_id) REFERENCES forms(form_id) ON DELETE CASCADE,
    FOREIGN KEY (approver_id) REFERENCES users(user_id) ON DELETE CASCADE,
    INDEX idx_form (form_id),
    INDEX idx_approver (approver_id),
    INDEX idx_type (approval_type)
);

-- Payments table (payment records)
CREATE TABLE IF NOT EXISTS payments (
    payment_id INT AUTO_INCREMENT PRIMARY KEY,
    form_id INT UNIQUE NOT NULL,
    amount DECIMAL(10, 2) NOT NULL,
    transaction_id VARCHAR(100),
    receipt_url VARCHAR(255),
    verified BOOLEAN DEFAULT FALSE,
    payment_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (form_id) REFERENCES forms(form_id) ON DELETE CASCADE,
    INDEX idx_form_payment (form_id),
    INDEX idx_verified (verified)
);

-- Email notifications table (optional - for tracking sent emails)
CREATE TABLE IF NOT EXISTS email_notifications (
    notification_id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    form_id INT,
    subject VARCHAR(255),
    body TEXT,
    status ENUM('pending', 'sent', 'failed') DEFAULT 'pending',
    sent_at TIMESTAMP NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
    FOREIGN KEY (form_id) REFERENCES forms(form_id) ON DELETE CASCADE,
    INDEX idx_user_notification (user_id),
    INDEX idx_status_notification (status)
);

-- Insert sample data for testing
-- Default password for all users is 'password123' (hashed with bcrypt)
-- You'll need to update this hash based on your bcrypt implementation

-- Insert sample teachers
INSERT INTO users (email, password, name, role, department) VALUES
('teacher1@college.edu', '$2b$10$YourHashedPasswordHere', 'Dr. John Smith', 'teacher', 'Computer Science'),
('teacher2@college.edu', '$2b$10$YourHashedPasswordHere', 'Prof. Jane Doe', 'teacher', 'Mathematics');

-- Insert sample accounts staff
INSERT INTO users (email, password, name, role, department) VALUES
('accounts@college.edu', '$2b$10$YourHashedPasswordHere', 'Mr. Account Manager', 'accounts', 'Accounts'),
('finance@college.edu', '$2b$10$YourHashedPasswordHere', 'Ms. Finance Officer', 'accounts', 'Finance');

-- Insert sample students
INSERT INTO users (email, password, name, role, department) VALUES
('student1@college.edu', '$2b$10$YourHashedPasswordHere', 'Alice Johnson', 'student', 'Computer Science'),
('student2@college.edu', '$2b$10$YourHashedPasswordHere', 'Bob Williams', 'student', 'Mathematics');

-- Create view for form status summary
CREATE VIEW form_status_summary AS
SELECT 
    f.form_id,
    u.name AS student_name,
    u.department,
    f.exam_type,
    f.semester,
    f.status,
    f.submitted_at,
    ta.name AS teacher_approver,
    aa.name AS accounts_approver
FROM forms f
JOIN users u ON f.student_id = u.user_id
LEFT JOIN approvals tap ON f.form_id = tap.form_id AND tap.approval_type = 'teacher'
LEFT JOIN users ta ON tap.approver_id = ta.user_id
LEFT JOIN approvals aap ON f.form_id = aap.form_id AND aap.approval_type = 'accounts'
LEFT JOIN users aa ON aap.approver_id = aa.user_id;

-- Create stored procedure for getting department statistics
DELIMITER //
CREATE PROCEDURE GetDepartmentStatistics(IN dept_name VARCHAR(100))
BEGIN
    SELECT 
        COUNT(DISTINCT f.form_id) as total_forms,
        SUM(CASE WHEN f.status = 'completed' THEN 1 ELSE 0 END) as completed_forms,
        SUM(CASE WHEN f.status = 'pending' THEN 1 ELSE 0 END) as pending_forms,
        SUM(CASE WHEN f.status LIKE '%rejected%' THEN 1 ELSE 0 END) as rejected_forms
    FROM forms f
    JOIN users u ON f.student_id = u.user_id
    WHERE u.department = dept_name;
END //
DELIMITER ;

-- Create trigger to update form status after payment verification
DELIMITER //
CREATE TRIGGER after_payment_verified
AFTER UPDATE ON payments
FOR EACH ROW
BEGIN
    IF NEW.verified = TRUE AND OLD.verified = FALSE THEN
        UPDATE forms 
        SET status = 'completed' 
        WHERE form_id = NEW.form_id;
    END IF;
END //
DELIMITER ;

-- Grant appropriate permissions (adjust as needed)
-- GRANT SELECT, INSERT, UPDATE ON exam_portal.* TO 'app_user'@'localhost';
-- GRANT DELETE ON exam_portal.forms TO 'app_user'@'localhost';
-- GRANT DELETE ON exam_portal.approvals TO 'app_user'@'localhost';

COMMIT;
