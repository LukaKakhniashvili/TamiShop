export const orderStatuses = ['pending', 'processing', 'shipped', 'completed', 'cancelled'];
export const statusLabels = { pending: 'მოლოდინში', processing: 'მუშავდება', shipped: 'გაგზავნილია', completed: 'დასრულებულია', cancelled: 'გაუქმებულია' };
export const statusPill = { pending: 'pill-warning', processing: 'pill-info', shipped: 'pill-accent', completed: 'pill-success', cancelled: 'pill-danger' };

export const paymentMethodLabels = { card: 'ბარათით', cod: 'კურიერთან' };
export const paymentStatusLabels = { pending: 'გადასახდელია', paid: 'გადახდილია', pay_on_delivery: 'გადახდა მიტანისას', failed: 'წარუმატებელი', cancelled: 'გაუქმებული', refunded: 'დაბრუნებულია' };
export const paymentStatusPill = { pending: 'pill-warning', paid: 'pill-success', pay_on_delivery: 'pill-info', failed: 'pill-danger', cancelled: 'pill-neutral', refunded: 'pill-neutral' };

export const conditionLabels = { new: 'ახალი', refurbished: 'განახლებული', used: 'მეორადი' };
export const roleLabels = { admin: 'ადმინისტრატორი', manager: 'მენეჯერი' };

// საინფორმაციო გვერდები: key — store-settings.pages-ის ველი
export const INFO_PAGES = {
  about: 'ჩვენ შესახებ',
  delivery: 'მიწოდება',
  payment: 'გადახდის მეთოდები',
  returns: 'დაბრუნება და გაცვლა',
  warranty: 'გარანტია',
  privacy: 'კონფიდენციალურობის პოლიტიკა',
  terms: 'წესები და პირობები',
};
