const mongoose = require('mongoose');

/** ატომური მრიცხველი (SKU-ს რიგითი ნომერი) */
const counterSchema = new mongoose.Schema({ _id: String, seq: { type: Number, default: 0 } }, { collection: 'counters' });

module.exports = mongoose.model('Counter', counterSchema);
