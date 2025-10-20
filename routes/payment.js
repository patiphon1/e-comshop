// routes/payment.js
const express = require('express');
const router = express.Router();
const QRCode = require('qrcode');
const promptpay = require('promptpay-qr');

// GET /payment/pp-qr?amount=123.45
router.get('/pp-qr', async (req, res) => {
  try {
    const ppId = process.env.PROMPTPAY_ID;
    if (!ppId || !ppId.trim()) {
      return res.status(500).send('Missing PROMPTPAY_ID');
    }

    const amount = Math.max(0, Number(parseFloat(req.query.amount || '0').toFixed(2)));
    const payload = promptpay(ppId, { amount });
    const pngBuffer = await QRCode.toBuffer(payload, { type: 'png', margin: 1, scale: 8 });

    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'no-store'); // กัน cache ตอนเทสต์
    return res.send(pngBuffer);
  } catch (err) {
    console.error('QR gen error', err);
    return res.status(500).send('QR gen error');
  }
});

module.exports = router;
