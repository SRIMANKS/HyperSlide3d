export async function copyPuzzleLink(path, fallback, status) {
  const url = new URL(path, location.origin).href;
  try {
    await navigator.clipboard.writeText(url);
    status.textContent = 'Puzzle link copied.';
    fallback.hidden = true;
  } catch {
    fallback.value = url;
    fallback.hidden = false;
    status.textContent = 'Select and copy the puzzle link.';
    fallback.focus();
    fallback.select();
  }
}
