if (typeof chrome !== 'undefined' && chrome.runtime) {
  // Check for stored scan results on popup load
  document.addEventListener('DOMContentLoaded', () => {
    chrome.storage.local.get('pendingDownload', (data) => {
      if (data.pendingDownload && data.pendingDownload.type === 'SCAN_RESULT') {
        handleScanResult(data.pendingDownload);
      }
    });
  });

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.type === 'SCAN_RESULT') {
      handleScanResult(message);
    } else if (message.type === 'DOWNLOAD_STARTED') {
      const resultDiv = document.getElementById('result');
      if (resultDiv) {
        resultDiv.textContent = 'Downloading...';
      }
    } else if (message.type === 'DOWNLOAD_CANCELLED') {
      const resultDiv = document.getElementById('result');
      if (resultDiv) {
        resultDiv.textContent = 'Download cancelled';
      }
    } else if (message.type === 'DOWNLOAD_ERROR') {
      const resultDiv = document.getElementById('result');
      if (resultDiv) {
        resultDiv.textContent = `Download error: ${message.error}`;
      }
    }
  });

  function handleScanResult(message) {
    const resultDiv = document.getElementById('result');
    const downloadBtn = document.getElementById('downloadBtn');
    const buttonContainer = document.getElementById('buttonContainer');
    const yesBtn = document.getElementById('yesBtn');
    const noBtn = document.getElementById('noBtn');

    if (resultDiv && downloadBtn && buttonContainer && yesBtn && noBtn) {
      if (message.result === 'benign') {
        resultDiv.textContent = 'Benign image';
        resultDiv.className = 'benign';
        downloadBtn.textContent = 'Download';
        downloadBtn.className = 'benign';
        downloadBtn.style.display = 'block';
        buttonContainer.style.display = 'none';
        downloadBtn.onclick = () => {
          chrome.runtime.sendMessage({
            type: 'PROCEED_DOWNLOAD',
            downloadId: message.downloadId,
            url: message.url
          });
          downloadBtn.disabled = true;
        };
      } else if (message.result === 'error') {
        resultDiv.textContent = `Scan Error: ${message.error}`;
        resultDiv.className = 'malicious';
        downloadBtn.textContent = 'Do you want to download?';
        downloadBtn.className = 'malicious';
        downloadBtn.style.display = 'block';
        buttonContainer.style.display = 'none';
        downloadBtn.onclick = () => {
          chrome.runtime.sendMessage({
            type: 'PROCEED_DOWNLOAD',
            downloadId: message.downloadId,
            url: message.url
          });
          downloadBtn.disabled = true;
        };
      } else {
        resultDiv.textContent = 'Malicious image';
        resultDiv.className = 'malicious';
        downloadBtn.textContent = 'Do you want to download?';
        downloadBtn.className = 'malicious';
        downloadBtn.style.display = 'block';
        buttonContainer.style.display = 'block';
        yesBtn.onclick = () => {
          chrome.runtime.sendMessage({
            type: 'PROCEED_DOWNLOAD',
            downloadId: message.downloadId,
            url: message.url
          });
          downloadBtn.disabled = true;
          yesBtn.disabled = true;
          noBtn.disabled = true;
        };
        noBtn.onclick = () => {
          chrome.runtime.sendMessage({
            type: 'CANCEL_DOWNLOAD',
            downloadId: message.downloadId
          });
          downloadBtn.disabled = true;
          yesBtn.disabled = true;
          noBtn.disabled = true;
        };
      }
    }
  }
}