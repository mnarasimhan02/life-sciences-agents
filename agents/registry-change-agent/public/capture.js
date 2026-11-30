document
  .getElementById("capture-form")
  .addEventListener("submit", async (event) => {
    event.preventDefault();
    const status = document.getElementById("capture-status");
    status.textContent = "Checking and saving source records…";
    try {
      const response = await fetch("/api/history/capture", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: document.getElementById("capture-data").value,
      });
      const result = await response.json();
      if (!response.ok)
        throw new Error(
          result.error ?? "The source capture could not be saved.",
        );
      status.textContent = `Saved ${result.capturedPages} historical records for ${result.nctId}, with ${result.historyEntries} entries in the history index.`;
    } catch (error) {
      status.textContent = error.message;
    }
  });
