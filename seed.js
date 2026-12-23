// Starting catalogue. Used only the first time (when data/db.json does not exist).
const c = (name, hex) => ({ name, hex });
const p = (id, name, category, model, price, compareAt, stock, tagline, description, colors, featured = false) =>
  ({ id, name, category, model, price, compareAt, stock, tagline, description, colors, featured, image: '', active: true });

exports.seed = () => ({
  settings: {
    storeName: 'NOCTRA',
    announcement: 'Free delivery across India on orders above ₹9,999',
    heroTitle: 'Sound, shaped after dark.',
    heroText: 'Objects for listening, keeping time and lighting a quiet room. Designed in small runs and built to be repaired.',
    shippingFee: 249,
    freeShippingOver: 9999
  },
  products: [
    p('p-halo', 'Halo One', 'Audio', 'headphones', 24990, 29990, 18, 'Over-ear wireless headphones',
      '40 mm drivers, adaptive noise cancelling and 38 hours on a charge. Memory-foam cushions swap out by hand.',
      [c('Champagne', '#c9a878'), c('Graphite', '#3a3d45'), c('Glacier', '#cfd8e3')], true),
    p('p-orbit', 'Orbit 39', 'Timepieces', 'watch', 18490, 0, 12, 'Automatic watch, 39 mm',
      'Sapphire crystal, 42-hour power reserve and 100 m water resistance on a quick-release strap.',
      [c('Steel', '#c4c9d1'), c('Gold', '#d0a85c'), c('Onyx', '#2b2d33')], true),
    p('p-pillar', 'Pillar', 'Audio', 'speaker', 15990, 17990, 25, 'Room-filling wireless speaker',
      '360-degree sound from a woven aluminium column. Pair two for stereo.',
      [c('Midnight', '#27324a'), c('Sand', '#b9a98e'), c('Graphite', '#35373d')], true),
    p('p-pebble', 'Pebble Buds', 'Audio', 'earbuds', 8990, 0, 40, 'True wireless earbuds',
      'Six microphones for clear calls, 30 hours with the case and sweat resistance for daily wear.',
      [c('Pearl', '#e6e2da'), c('Ink', '#22262f'), c('Sage', '#8a9b8c')]),
    p('p-ember', 'Ember Lamp', 'Living', 'lamp', 7490, 0, 9, 'Dimmable table lamp',
      'Warm 2700 K light with stepless touch dimming. Runs cordless for 12 hours.',
      [c('Brass', '#b8935a'), c('Black', '#24252a'), c('Ivory', '#e4dccb')]),
    p('p-meridian', 'Meridian', 'Eyewear', 'glasses', 6490, 7990, 4, 'Polarised round sunglasses',
      'Hand-finished titanium frame with UV400 polarised lenses. Weighs 21 grams.',
      [c('Gold', '#c9a25e'), c('Gunmetal', '#4a4e57'), c('Silver', '#cdd2da')])
  ],
  orders: []
});
