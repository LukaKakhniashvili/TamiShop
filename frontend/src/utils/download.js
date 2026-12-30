import api from '../api/axios';

/** ფაილის ჩამოტვირთვა ავტორიზაციით (ბმული ტოკენს ვერ გადასცემს) */
export const downloadFile = async (url, name, params) => {
  const { data } = await api.get(url, { params, responseType: 'blob' });
  const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(data), download: name });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
};
