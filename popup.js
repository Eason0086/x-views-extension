var sw = document.getElementById('sw');
chrome.storage.local.get(['enabled'], function (r) { sw.checked = r.enabled !== false; });
sw.addEventListener('change', function () { chrome.storage.local.set({ enabled: sw.checked }); });
