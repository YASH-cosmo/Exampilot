# WARP.md

This file provides guidance to WARP (warp.dev) when working with code in this repository.

## Project Overview

This is an Online Exam Form Submission Portal for college - a Node.js/Express application that digitizes the exam form submission workflow. The system handles student form submissions, teacher approvals, and accounts verification with automated email notifications.

## Common Development Commands

### Installation and Setup
```bash
# Install dependencies
npm install

# Set up MySQL database (requires MySQL 8.0+)
mysql -u root -p < database/schema.sql

# Configure environment variables
# Copy config/.env.example to config/.env and update values
```

### Development Commands
```bash
# Start development server with auto-reload
npm run dev

# Start production server
npm start

# The server runs on port 3000 by default (configurable via .env)
```

### Database Operations
```bash
# Connect to MySQL database
mysql -u root -p exam_portal

# Run schema updates
mysql -u root -p exam_portal < database/schema.sql
```

## Architecture Overview

### Three-Tier Architecture
The application follows a three-tier architecture with distinct portals for different user roles:

1. **Student Portal** (`frontend/index.html`, `frontend/student-dashboard.html`)
   - Form submission and document upload
   - Payment receipt upload
   - Status tracking

2. **Teacher Portal** (`frontend/teacher-login.html`)
   - Form verification and approval
   - Student form review
   - Comments and feedback

3. **Accounts Portal** (`frontend/accounts-login.html`)
   - Payment verification
   - Final approval
   - Report generation

### Backend Structure
```
backend/
├── server.js           # Main Express server, database connection, route mounting
├── routes/            
│   ├── authRoutes.js   # Registration, login, JWT token generation
│   ├── studentRoutes.js # Form submission, document upload, status check
│   ├── teacherRoutes.js # Form approval/rejection workflows
│   └── accountsRoutes.js # Payment verification, final approval
├── middleware/
│   ├── authMiddleware.js # JWT token verification
│   └── roleMiddleware.js # Role-based access control
└── uploads/           # Document and receipt storage
```

### Database Design
The MySQL database (`exam_portal`) contains four main tables:
- **users**: Stores user credentials and roles (student/teacher/accounts)
- **forms**: Exam form submissions with status tracking
- **approvals**: Approval workflow history
- **payments**: Payment records and verification status

### API Structure
All APIs follow RESTful conventions under `/api/`:
- `/api/auth/*` - Authentication endpoints (register, login, verify)
- `/api/student/*` - Student operations (form submission, uploads)
- `/api/teacher/*` - Teacher operations (form review, approval)
- `/api/accounts/*` - Accounts operations (payment verification)

### Authentication Flow
1. Users authenticate using college email (@college.edu domain)
2. Passwords are hashed using bcrypt
3. JWT tokens are generated for session management
4. Role-based middleware restricts access to specific endpoints

### File Upload System
- Uses Multer middleware for handling file uploads
- Documents stored in `backend/uploads/` directory
- Supports payment receipts and required documents

### Email Notification System
- Nodemailer integration for automated emails
- Notifications sent at each workflow stage:
  - Form submission confirmation
  - Teacher approval/rejection
  - Final approval from accounts

## Environment Configuration

The application requires a `.env` file in the `config/` directory with the following variables:
```
PORT=3000
DB_HOST=localhost
DB_USER=root
DB_PASSWORD=yourpassword
DB_NAME=exam_portal
JWT_SECRET=your_jwt_secret
EMAIL_HOST=smtp.gmail.com
EMAIL_USER=your_email@gmail.com
EMAIL_PASSWORD=your_app_password
```

## Development Workflow

### Adding New Features
1. Define new routes in appropriate route file (`backend/routes/`)
2. Add database schema changes to `database/schema.sql`
3. Implement middleware if role-based access is needed
4. Update frontend pages in `frontend/` directory

### Testing API Endpoints
The server provides a root endpoint that lists all available API endpoints:
```bash
curl http://localhost:3000/
```

### Database Modifications
When modifying the database schema:
1. Update `database/schema.sql` with new tables/columns
2. Run migration: `mysql -u root -p exam_portal < database/schema.sql`
3. Update corresponding model queries in route files

## Important Technical Considerations

### Security
- JWT tokens expire after 24 hours
- College email domain validation (@college.edu)
- Password hashing with bcrypt (salt rounds: 10)
- Role-based access control on all protected routes

### File Handling
- Upload directory: `backend/uploads/`
- Static file serving configured at `/uploads` route
- Multer handles multipart/form-data

### Database Connection
- MySQL2 library for database operations
- Connection pooling not currently implemented (single connection)
- Graceful shutdown handler closes database connection

### CORS Configuration
- CORS enabled for all origins (update for production)
- Body parser configured for JSON and URL-encoded data

## Debugging Common Issues

### Database Connection Errors
Check MySQL service is running and credentials in `config/.env` are correct:
```bash
# Windows
net start MySQL80

# Linux/Mac
sudo service mysql start
```

### Port Already in Use
Change PORT in `.env` file or kill existing process:
```bash
# Find process using port 3000
netstat -ano | findstr :3000

# Kill process (Windows)
taskkill /PID <process_id> /F
```

### JWT Token Errors
Ensure JWT_SECRET is set in `.env` and consistent across server restarts.

### Email Sending Issues
For Gmail, enable "Less secure app access" or use App Passwords for EMAIL_PASSWORD in `.env`.
