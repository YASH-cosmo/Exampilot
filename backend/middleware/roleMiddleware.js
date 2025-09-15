const roleMiddleware = (allowedRoles) => {
    return (req, res, next) => {
        // Check if user is authenticated
        if (!req.user) {
            return res.status(401).json({ error: 'Authentication required' });
        }
        
        // Check if user has the required role
        if (!allowedRoles.includes(req.user.role)) {
            return res.status(403).json({ 
                error: 'Access denied',
                message: `This resource requires one of the following roles: ${allowedRoles.join(', ')}`,
                userRole: req.user.role
            });
        }
        
        next();
    };
};

module.exports = roleMiddleware;
