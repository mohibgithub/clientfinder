'use strict';

const DB = require('../data/db');
const PLAN_LIMITS = { free:10, pro:100, premium:999999 };

const increment = (req, res) => {
  const { email, usage } = req.body;
  if (!email) return res.status(400).json({ error:'Email required' });

  const normalEmail = email.trim().toLowerCase();
  const user = DB.findOne('users', u => u.email === normalEmail);
  if (!user) return res.status(404).json({ error:'User not found' });

  const limit = PLAN_LIMITS[user.plan] || 10;

  if (user.usage >= limit) {
    return res.status(403).json({ error:'limit_reached', limit });
  }

  const newUsage = usage !== undefined ? usage : (user.usage || 0) + 1;
  const totalSearches = (user.totalSearches || 0) + 1;

  DB.update('users', u => u.email === normalEmail, {
    usage: newUsage,
    totalSearches
  });

  return res.json({
    success:true,
    usage: newUsage,
    remaining: Math.max(0, limit - newUsage)
  });
};

const getUsage = (req, res) => {
  const email = decodeURIComponent(req.params.email).toLowerCase();
  const user  = DB.findOne('users', u => u.email === email);

  if (!user) return res.status(404).json({ error:'User not found' });

  const limit = PLAN_LIMITS[user.plan] || 10;

  return res.json({
    success:true,
    plan: user.plan,
    usage: user.usage || 0,
    limit,
    remaining: Math.max(0, limit - (user.usage || 0))
  });
};

module.exports = {
  increment,
  getUsage
};