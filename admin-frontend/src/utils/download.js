import api from '../api/axios';

/** ექსპორტი (CSV, XLSX): ფაილის სახელს სერვერი განსაზღვრავს. შეცდომა ჩვეულებრივი JSON-ით ბრუნდება (errorText) */
export const downloadFile = async (path, params) => {
  let response;
  try {
    response = await api.get(path, { params, responseType: 'blob' });
  } catch (err) {
    if (err.response?.data instanceof Blob) err.response.data = JSON.parse((await err.response.data.text()) || '{}');
    throw err;
  }
  const url = URL.createObjectURL(response.data);
  const link = document.createElement('a');
  link.href = url;
  link.download = /filename="([^"]+)"/.exec(response.headers['content-disposition'] || '')?.[1] || 'arigato_export.csv';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
