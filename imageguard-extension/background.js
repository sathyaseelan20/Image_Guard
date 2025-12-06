if (typeof chrome !== 'undefined' && chrome.downloads) {
  chrome.downloads.onDeterminingFilename.addListener((downloadItem, suggest) => {
    // Check if the file is an image
    const imageExtensions = ['.png', '.jpg', '.jpeg', '.gif', '.bmp', '.webp'];
    const isImage = imageExtensions.some(ext => downloadItem.filename.toLowerCase().endsWith(ext)) || 
                    (downloadItem.url.startsWith("data:image") && 
                     downloadItem.url.match(/data:image\/(png|jpeg|gif|bmp|webp);base64,/));

    if (isImage) {
      // Store download details
      const downloadDetails = {
        url: downloadItem.url,
        filename: downloadItem.filename,
        downloadId: downloadItem.id
      };

      // Pause the download to allow scanning
      chrome.downloads.pause(downloadItem.id, () => {
        if (chrome.runtime.lastError) {
          console.error('Error pausing download:', chrome.runtime.lastError);
          suggest({ filename: downloadItem.filename, conflictAction: 'uniquify' });
          return;
        }

        fetch('http://localhost:8000/scan', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({ url: downloadItem.url })
        })
        .then(response => {
          if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
          }
          return response.json();
        })
        .then(data => {
          // Store scan result
          const scanResult = {
            type: 'SCAN_RESULT',
            result: data.result,
            downloadId: downloadItem.id,
            url: downloadItem.url,
            confidence: data.confidence
          };
          chrome.storage.local.set({ pendingDownload: { ...downloadDetails, ...scanResult } }, () => {
            // Notify user to open popup
            chrome.notifications.create({
              type: 'basic',
              iconUrl: 'icon48.png',
              title: `ImageGuard: ${data.result === 'benign' ? 'Benign' : 'Malicious'} Image Detected`,
              message: 'Click the ImageGuard extension icon to review and approve the download.'
            });
          });
        })
        .catch(error => {
          console.error('Error scanning image:', error);
          // Store error details
          const errorResult = {
            type: 'SCAN_RESULT',
            result: 'error',
            downloadId: downloadItem.id,
            url: downloadItem.url,
            error: error.message
          };
          chrome.storage.local.set({ pendingDownload: { ...downloadDetails, ...errorResult } }, () => {
            // Notify user to open popup
            chrome.notifications.create({
              type: 'basic',
              iconUrl: 'icon48.png',
              title: 'ImageGuard: Scan Error',
              message: 'Click the ImageGuard extension icon to review the download.'
            });
          });
        });
      });
    } else {
      // Allow non-image downloads to proceed immediately
      suggest({ filename: downloadItem.filename, conflictAction: 'uniquify' });
    }
  });

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.type === 'PROCEED_DOWNLOAD') {
      // Extract file extension safely
      const urlParts = message.url.split('.');
      const extension = urlParts.length > 1 ? urlParts.pop().split(/#|\?/)[0] : 'png';
      chrome.downloads.download({
        url: message.url,
        filename: `ImageGuard_${Date.now()}_${Math.random().toString(36).substring(2, 15)}.${extension}`,
        conflictAction: 'uniquify',
        saveAs: true // Trigger "Save As" dialog
      }, (downloadId) => {
        if (chrome.runtime.lastError) {
          console.error('Error initiating download:', chrome.runtime.lastError);
          chrome.runtime.sendMessage({
            type: 'DOWNLOAD_ERROR',
            downloadId: message.downloadId,
            error: chrome.runtime.lastError.message
          });
        } else {
          chrome.runtime.sendMessage({
            type: 'DOWNLOAD_STARTED',
            downloadId
          });
        }
      });
      chrome.storage.local.remove('pendingDownload');
    } else if (message.type === 'CANCEL_DOWNLOAD') {
      chrome.downloads.cancel(message.downloadId, () => {
        if (chrome.runtime.lastError) {
          console.error('Error cancelling download:', chrome.runtime.lastError);
        }
        chrome.runtime.sendMessage({
          type: 'DOWNLOAD_CANCELLED',
          downloadId: message.downloadId
        });
        chrome.storage.local.remove('pendingDownload');
      });
    }
  });
}