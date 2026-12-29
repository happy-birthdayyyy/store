// Starting data: store settings only, no products or banners. Used when data/db.json does not exist.
const fs = require('fs');
const path = require('path');
const qr = () => 'data:image/png;base64,' + fs.readFileSync(path.join(__dirname, 'payment-qr.png')).toString('base64');

exports.seed = () => ({
  settings: {
    storeName: 'NEXORA',
    announcement: 'Free delivery on orders above ₹9,999',
    upiId: '9048658170@fam',
    qrImage: qr(),
    supportPhone: '',
    deliveryDays: 5,
    shippingFee: 249,
    freeShippingOver: 9999
  },
  banners: [],
  products: [],
  orders: []
});
