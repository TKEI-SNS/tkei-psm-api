// server.js - Backend for TK Elevator Cost Approval Portal
const express = require('express');
const cors = require('cors');
const nodemailer = require('nodemailer');
const { createClient } = require('@supabase/supabase-js');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json({ limit: '10mb' }));

// Supabase client
const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_ANON_KEY
);

// Email transporter (using Gmail/Outlook)
const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST, // smtp.gmail.com or smtp.office365.com
  port: 587,
  secure: false,
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS
  }
});

// Health check
app.get('/', (req, res) => {
  res.json({ 
    status: 'online', 
    service: 'TK Elevator Cost Approval API',
    version: '1.0.0'
  });
});

// ==================== FORMS API ====================

// Create new form
app.post('/api/forms', async (req, res) => {
  try {
    const { formNo, vendor, vendorCode, date, category, note, items, signatories, quarterlyImpact } = req.body;
    
    const { data, error } = await supabase
      .from('forms')
      .insert([{
        form_no: formNo,
        vendor,
        vendor_code: vendorCode,
        date,
        category,
        note,
        items,
        signatories,
        quarterly_impact: quarterlyImpact,
        status: 'pending',
        created_at: new Date().toISOString()
      }])
      .select();
    
    if (error) throw error;
    
    res.json({ success: true, data: data[0] });
  } catch (error) {
    console.error('Create form error:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// Get all forms
app.get('/api/forms', async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('forms')
      .select('*')
      .order('created_at', { ascending: false });
    
    if (error) throw error;
    
    res.json({ success: true, data });
  } catch (error) {
    console.error('Get forms error:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// Get single form
app.get('/api/forms/:id', async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('forms')
      .select('*')
      .eq('id', req.params.id)
      .single();
    
    if (error) throw error;
    
    res.json({ success: true, data });
  } catch (error) {
    console.error('Get form error:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// Update form (for signatures, status changes)
app.patch('/api/forms/:id', async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('forms')
      .update(req.body)
      .eq('id', req.params.id)
      .select();
    
    if (error) throw error;
    
    res.json({ success: true, data: data[0] });
  } catch (error) {
    console.error('Update form error:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// ==================== SIGNATURES API ====================

// Submit signature
app.post('/api/signatures', async (req, res) => {
  try {
    const { formId, signatoryId, signatureData } = req.body;
    
    // Update form with signature
    const { data: form, error: formError } = await supabase
      .from('forms')
      .select('signatories')
      .eq('id', formId)
      .single();
    
    if (formError) throw formError;
    
    // Update signatory status
    const signatories = form.signatories.map(sig => {
      if (sig.id === signatoryId) {
        return { ...sig, status: 'signed', signature: signatureData, signedAt: new Date().toISOString() };
      }
      return sig;
    });
    
    // Find next signatory
    const currentIndex = signatories.findIndex(s => s.id === signatoryId);
    if (currentIndex < signatories.length - 1) {
      signatories[currentIndex + 1].status = 'pending';
    }
    
    const { data, error } = await supabase
      .from('forms')
      .update({ signatories })
      .eq('id', formId)
      .select();
    
    if (error) throw error;
    
    res.json({ success: true, data: data[0] });
  } catch (error) {
    console.error('Submit signature error:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// ==================== EMAIL API ====================

// Send email to signatory
app.post('/api/send-email', async (req, res) => {
  try {
    const { to, subject, html, formNo } = req.body;
    
    const mailOptions = {
      from: `"TK Elevator Cost Approval" <${process.env.SMTP_USER}>`,
      to,
      subject: subject || `Cost Approval Form #${formNo} - Signature Required`,
      html: html || `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <h2 style="color: #0d3b52;">Cost Approval Form Ready for Signature</h2>
          <p>Dear Signatory,</p>
          <p>A cost approval form #${formNo} is ready for your review and signature.</p>
          <p><a href="${process.env.FRONTEND_URL}/signing-portal-complete.html" 
                style="background: #10b981; color: white; padding: 12px 24px; 
                       text-decoration: none; border-radius: 6px; display: inline-block;">
             View Form & Sign
          </a></p>
          <p style="color: #666; font-size: 0.9rem; margin-top: 20px;">
            This is an automated email from TK Elevator Cost Approval System.
          </p>
        </div>
      `
    };
    
    await transporter.sendMail(mailOptions);
    
    res.json({ success: true, message: 'Email sent successfully' });
  } catch (error) {
    console.error('Send email error:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// Test email configuration
app.get('/api/test-email', async (req, res) => {
  try {
    await transporter.verify();
    res.json({ success: true, message: 'Email configuration is valid' });
  } catch (error) {
    console.error('Email test error:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// Start server
app.listen(PORT, () => {
  console.log(`🚀 TK Elevator Cost Approval API running on port ${PORT}`);
  console.log(`📧 Email: ${process.env.SMTP_USER || 'Not configured'}`);
  console.log(`💾 Database: ${process.env.SUPABASE_URL ? 'Connected' : 'Not configured'}`);
});
