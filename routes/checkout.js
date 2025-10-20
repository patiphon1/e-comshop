// routes/checkout.js
var express = require('express');
var router = express.Router();
var db = require('../db');
const multer = require('multer');
const path = require('path');

// ===== ตั้งค่าอัปโหลดสลิปลง public/images =====
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, 'public/images/'),
  filename: (req, file, cb) => {
    const unique = Date.now() + path.extname(file.originalname);
    cb(null, 'slip_' + unique);
  },
});
const upload = multer({ storage });

// ===== รับเช็คเอาต์ =====
// - รับฟอร์มที่ส่งมาจากหน้า carts (มี cart_ids[], product_ids[], quantities[], prices[])
// - รองรับ 2 วิธีชำระ: PromptPay (pp) / โอนบัญชี (bank)
//   - pp  : ไม่ต้องมีสลิป → สถานะ "สำเร็จ"
//   - bank: ต้องมีไฟล์สลิป → สถานะ "กำลังตรวจสอบสลีป"
// - เสร็จแล้วอัปเดตสต็อก, ลบ cart และพาไปหน้า /myorders
router.post('/checkout', upload.single('paymentSlip'), (req, res) => {
  // ปรับให้ค่าที่รับมาเป็น array เสมอ
  const productIds = Array.isArray(req.body.product_ids) ? req.body.product_ids : (req.body.product_ids ? [req.body.product_ids] : []);
  const quantities = Array.isArray(req.body.quantities) ? req.body.quantities : (req.body.quantities ? [req.body.quantities] : []);
  const prices = Array.isArray(req.body.prices) ? req.body.prices : (req.body.prices ? [req.body.prices] : []);
  const cartIds = Array.isArray(req.body.cart_ids) ? req.body.cart_ids : (req.body.cart_ids ? [req.body.cart_ids] : []);

  const userId = req.session.userId; 
  const slipImage = req.file ? '/images/' + req.file.filename : null;
  const payTab = (req.body.activePayTab || 'pp').trim(); // 'pp' | 'bank'

  // ตรวจความครบถ้วนพื้นฐาน
  if (!userId) return res.redirect('/login');
  if (!productIds.length) return res.status(400).send('ข้อมูลไม่ครบ');

  // ถ้าเป็นโอนบัญชี ต้องมีสลิป
  if (payTab === 'bank' && !slipImage) {
    return res.status(400).send('กรุณาแนบสลิปการชำระเงิน');
  }

  let index = 0;

  function processNext() {
    if (index >= productIds.length) {
      // ✅ ทำครบทุกแถวแล้ว → ไปหน้า myorders
      return res.redirect('/myorders');
    }

    const pid = productIds[index];
    const qty = Number(quantities[index] || 0);
    const price = Number(prices[index] || 0);
    const cartId = cartIds[index];

    // สถานะตามวิธีชำระ
    let status = 'กำลังตรวจสอบสลีป';
    if (payTab === 'pp') status = 'สำเร็จ'; // PromptPay QR สำเร็จ

    // 1) บันทึกลง orders
    db.query(
      `INSERT INTO orders (user_id, product_id, quantity, price, slip_image, status)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [userId, pid, qty, price, slipImage, status],
      (err) => {
        if (err) {
          console.error('Insert order error:', err);
          return res.status(500).send('เกิดข้อผิดพลาด');
        }

        // 2) ตัดสต็อก (กันติดลบ)
        db.query(
          `UPDATE products SET quantity = quantity - ? WHERE product_id = ? AND quantity >= ?`,
          [qty, pid, qty],
          (err) => {
            if (err) {
              console.error('Update quantity error:', err);
              return res.status(500).send('เกิดข้อผิดพลาด');
            }

            // 3) ลบออกจากตะกร้า
            if (!cartId) {
              index++;
              return processNext();
            }
            db.query(
              `DELETE FROM carts WHERE cart_id = ?`,
              [cartId],
              (err) => {
                if (err) {
                  console.error('Delete cart error:', err);
                  return res.status(500).send('เกิดข้อผิดพลาด');
                }
                index++;
                processNext();
              }
            );
          }
        );
      }
    );
  }

  processNext();
});

module.exports = router;
