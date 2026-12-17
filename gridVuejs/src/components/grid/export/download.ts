/** Saves the bytes as a file through a temporary download link */
export function downloadFile(data: Uint8Array<ArrayBuffer>, fileName: string, type: string): void {
  const url = URL.createObjectURL(new Blob([data], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  link.style.display = 'none'
  document.body.appendChild(link)
  link.click()
  link.remove()
  // Some browsers start the download asynchronously: keep the URL alive a little longer
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
