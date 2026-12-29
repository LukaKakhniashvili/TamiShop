// შეკვეთის სტატუსები და დაშვებული გადასვლები — ერთადერთი წყარო (მოდელი, სტატუსის განახლება, CSV)
const ORDER_STATUS_LABELS = {
  pending: 'მოლოდინში',
  processing: 'მუშავდება',
  shipped: 'გაგზავნილია',
  completed: 'დასრულებულია',
  cancelled: 'გაუქმებულია',
};
const ORDER_STATUSES = Object.keys(ORDER_STATUS_LABELS);

// მხოლოდ თანმიმდევრულად წინ; გაუქმება — ნებისმიერი ეტაპიდან; გაუქმებული შეკვეთა აღარ იცვლება
const ORDER_TRANSITIONS = {
  pending: ['processing', 'cancelled'],
  processing: ['shipped', 'cancelled'],
  shipped: ['completed', 'cancelled'],
  completed: ['cancelled'],
  cancelled: [],
};

module.exports = { ORDER_STATUSES, ORDER_STATUS_LABELS, ORDER_TRANSITIONS };
