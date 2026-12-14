/** Fa scaricare un file generato nel browser (CSV, JSON), senza passare da un server. */
export function scaricaFile(nome: string, contenuto: string, tipo: string): void {
  const url = URL.createObjectURL(new Blob([contenuto], { type: tipo }));
  const link = document.createElement('a');
  link.href = url;
  link.download = nome;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
