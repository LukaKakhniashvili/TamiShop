const mongoose = require('mongoose');

/** შიდა შენიშვნა კლიენტზე: მხოლოდ პანელში. წაშლა არქივია, წინა ტექსტი ისტორიაში რჩება */
const noteSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    text: { type: String, required: true, maxlength: 2000 },
    author: { staff: { type: mongoose.Schema.Types.ObjectId, ref: 'StaffUser', required: true }, name: String },
    history: { type: [new mongoose.Schema({ text: String, at: Date }, { _id: false })], default: [] },
    editedAt: Date,
    archivedAt: { type: Date, default: null },
    archivedBy: { staff: { type: mongoose.Schema.Types.ObjectId, ref: 'StaffUser' }, name: String },
  },
  { timestamps: true, collection: 'customer_notes' }
);
noteSchema.index({ user: 1, archivedAt: 1, createdAt: -1 });

module.exports = mongoose.model('CustomerNote', noteSchema);
