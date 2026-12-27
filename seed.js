// Starting catalogue. Used only the first time (when data/db.json does not exist).
const c = (name, hex) => ({ name, hex });
const p = (id, name, category, model, price, compareAt, stock, tagline, description, colors, featured = false) =>
  ({ id, name, category, model, price, compareAt, stock, tagline, description, colors, featured, images: [], active: true });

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
  banners: [
    { id: 'b-sale', place: 'top', title: 'Year-end deals', text: 'Audio, watches, home and everyday picks at lower prices.', button: 'Shop now', link: '#/', color: '#163f94', image: '', active: true },
    { id: 'b-fashion', place: 'top', title: 'Fresh in Fashion', text: 'Shoes, backpacks and T-shirts.', button: 'See Fashion', link: '#/c/Fashion', color: '#8a2f5b', image: '', active: true },
    { id: 'b-audio', place: 'middle', title: 'Audio picks', text: 'Headphones, speakers and earbuds.', button: 'Explore', link: '#/c/Audio', color: '#11664f', image: '', active: true }
  ],
  products: [
    p('p-halo', 'Halo One', 'Audio', 'headphones', 24990, 29990, 18, 'Over-ear wireless headphones',
      '40 mm drivers, adaptive noise cancelling and 38 hours on a charge. Memory-foam cushions swap out by hand.',
      [c('Champagne', '#c9a878'), c('Graphite', '#3a3d45'), c('Glacier', '#cfd8e3')], true),
    p('p-orbit', 'Orbit 39', 'Watches', 'watch', 18490, 0, 12, 'Automatic watch, 39 mm',
      'Sapphire crystal, 42-hour power reserve and 100 m water resistance on a quick-release strap.',
      [c('Steel', '#c4c9d1'), c('Gold', '#d0a85c'), c('Onyx', '#2b2d33')], true),
    p('p-pillar', 'Pillar', 'Audio', 'speaker', 15990, 17990, 25, 'Room-filling wireless speaker',
      '360-degree sound from a woven aluminium column. Pair two for stereo.',
      [c('Midnight', '#27324a'), c('Sand', '#b9a98e'), c('Graphite', '#35373d')], true),
    p('p-pebble', 'Pebble Buds', 'Audio', 'earbuds', 8990, 0, 40, 'True wireless earbuds',
      'Six microphones for clear calls, 30 hours with the case and sweat resistance for daily wear.',
      [c('Pearl', '#e6e2da'), c('Ink', '#22262f'), c('Sage', '#8a9b8c')]),
    p('p-ember', 'Ember Lamp', 'Home', 'lamp', 7490, 0, 9, 'Dimmable table lamp',
      'Warm 2700 K light with stepless touch dimming. Runs cordless for 12 hours.',
      [c('Brass', '#b8935a'), c('Black', '#24252a'), c('Ivory', '#e4dccb')]),
    p('p-meridian', 'Meridian', 'Eyewear', 'glasses', 6490, 7990, 4, 'Polarised round sunglasses',
      'Hand-finished titanium frame with UV400 polarised lenses. Weighs 21 grams.',
      [c('Gold', '#c9a25e'), c('Gunmetal', '#4a4e57'), c('Silver', '#cdd2da')])
    ,p('p-volt', 'Volt 5G Phone', 'Mobiles', 'phone', 17999, 21999, 30, '6.6 inch display, 128 GB',
      '120 Hz display, 50 MP camera and a 5000 mAh battery.', [c('Blue', '#3567c9'), c('Black', '#24252a')])
    ,p('p-slate', 'Slate 14 Laptop', 'Electronics', 'laptop', 46990, 54990, 8, '14 inch, 16 GB RAM, 512 GB SSD',
      'A light laptop for study and office work.', [c('Silver', '#b9bec7'), c('Grey', '#5b606b')])
    ,p('p-stride', 'Stride Running Shoes', 'Fashion', 'shoe', 2499, 3999, 50, 'Cushioned everyday runners',
      'Breathable knit upper with a grippy rubber sole.', [c('Red', '#d8433b'), c('Navy', '#27324a'), c('Green', '#3f8f6b')])
    ,p('p-trail', 'Trail Backpack', 'Fashion', 'bag', 1799, 2499, 35, '28 litre with laptop sleeve',
      'Water-resistant fabric and a padded sleeve for laptops up to 15.6 inch.', [c('Olive', '#6f7d4a'), c('Black', '#2b2d33')])
    ,p('p-tee', 'Cotton T-Shirt', 'Fashion', 'tshirt', 499, 899, 100, 'Regular fit, 100% cotton',
      'Soft combed cotton in a regular fit.', [c('Teal', '#1f8a8a'), c('Mustard', '#d9a21b'), c('White', '#eceae4')])
    ,p('p-flask', 'Steel Water Bottle', 'Home', 'bottle', 699, 999, 60, '1 litre, keeps drinks cold',
      'Double-wall stainless steel with a leak-proof cap.', [c('Steel', '#a9b0ba'), c('Blue', '#2f6fb5')])
  ],
  orders: []
});
