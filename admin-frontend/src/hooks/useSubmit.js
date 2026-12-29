import { useRef, useState } from 'react';
import { errorText } from '../api/axios';

/** გაგზავნა ერთხელ, მიმდინარეობის ნიშნითა და შეცდომით. onFail აბრუნებს true-ს, თუ შეცდომა თვითონ დაამუშავა */
export const useSubmit = (action, onFail) => {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const sending = useRef(false); // state შემდეგ დახატვამდე არ იცვლება — ორმაგ გაგზავნას ref აჩერებს
  const submit = async (e) => {
    e?.preventDefault();
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (err) {
      if (!onFail?.(err)) setError(errorText(err));
    }
    sending.current = false;
    setBusy(false);
  };
  return { error, setError, busy, submit };
};
