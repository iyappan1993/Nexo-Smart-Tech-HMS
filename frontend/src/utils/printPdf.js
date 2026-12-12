import api from '../api/axios';

// Fetches a PDF with the login token and opens the print dialog for it.
export async function printPdf(url) {
  const response = await api.get(url, { responseType: 'blob' });
  const file = window.URL.createObjectURL(new Blob([response.data], { type: 'application/pdf' }));
  const iframe = document.createElement('iframe');
  iframe.style.display = 'none';
  iframe.src = file;
  iframe.onload = () => {
    iframe.contentWindow.focus();
    iframe.contentWindow.print();
  };
  document.body.appendChild(iframe);
}
