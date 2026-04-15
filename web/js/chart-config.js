let progressChart;
let summaryChart;

function getMigrationStats(payload) {
  const total = Number(payload.total_assets ?? 1500);
  const procesados = Number(payload.processed_assets ?? 450);
  const fallidos = Number(payload.failed_assets ?? 3);
  const pendientes = Math.max(total - procesados - fallidos, 0);

  return { total, procesados, fallidos, pendientes };
}

function getMigrationMeta(payload) {
  return {
    updatedAt: payload.updated_at || null,
    status: payload.current_status || "UNKNOWN",
    errorsCount: Array.isArray(payload.errors) ? payload.errors.length : 0,
    errors: Array.isArray(payload.errors) ? payload.errors.slice(0, 20) : [],
  };
}

function getBytesStats(payload) {
  return {
    downloaded: Number(payload.total_bytes_downloaded ?? 0),
    uploaded: Number(payload.total_bytes_uploaded ?? 0),
    migrated: Number(payload.total_bytes_migrated ?? 0),
  };
}

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return "0 B";
  }

  const units = ["B", "KB", "MB", "GB", "TB", "PB"];
  const exponent = Math.min(
    Math.floor(Math.log(bytes) / Math.log(1024)),
    units.length - 1,
  );
  const value = bytes / 1024 ** exponent;
  const digits = value >= 100 ? 0 : value >= 10 ? 1 : 2;
  return `${value.toFixed(digits)} ${units[exponent]}`;
}

function updateBytesDashboard(bytesStats) {
  const downloadedValue = document.getElementById("downloadedBytesValue");
  const uploadedValue = document.getElementById("uploadedBytesValue");
  const migratedValue = document.getElementById("migratedBytesValue");

  if (downloadedValue) {
    downloadedValue.textContent = formatBytes(bytesStats.downloaded);
  }

  if (uploadedValue) {
    uploadedValue.textContent = formatBytes(bytesStats.uploaded);
  }

  if (migratedValue) {
    migratedValue.textContent = formatBytes(bytesStats.migrated);
  }
}

function formatUpdatedAt(updatedAt) {
  if (!updatedAt) {
    return "--";
  }

  const normalized = updatedAt.replace(" ", "T");
  const date = new Date(normalized);

  if (Number.isNaN(date.getTime())) {
    return updatedAt;
  }

  return date.toLocaleString("es-ES");
}

function getStatusBadgeClasses(status) {
  switch (status) {
    case "RUNNING":
      return "bg-blue-100 text-blue-700";
    case "COMPLETED":
      return "bg-green-100 text-green-700";
    case "FAILED":
      return "bg-red-100 text-red-700";
    default:
      return "bg-gray-100 text-gray-700";
  }
}

function updateDashboardMeta(meta) {
  const statusBadge = document.getElementById("statusBadge");
  const updatedAtValue = document.getElementById("updatedAtValue");
  const errorsCountValue = document.getElementById("errorsCountValue");
  const errorsList = document.getElementById("errorsList");

  if (statusBadge) {
    statusBadge.className = `inline-flex items-center rounded-full px-3 py-1 text-sm font-semibold ${getStatusBadgeClasses(meta.status)}`;
    statusBadge.textContent = meta.status;
  }

  if (updatedAtValue) {
    updatedAtValue.textContent = formatUpdatedAt(meta.updatedAt);
  }

  if (errorsCountValue) {
    errorsCountValue.textContent = String(meta.errorsCount);
  }

  if (errorsList) {
    if (!meta.errors.length) {
      errorsList.innerHTML =
        '<div class="rounded-lg border border-dashed border-gray-200 p-4 text-sm text-gray-500">No hay errores para mostrar.</div>';
      return;
    }

    errorsList.innerHTML = meta.errors
      .map((entry) => {
        const guid = entry.guid || "Sin GUID";
        const message = entry.error || "Error sin descripcion";
        const time = entry.time || "--:--";

        return `
          <div class="rounded-lg border border-red-100 bg-red-50/60 p-4">
            <div class="flex items-start justify-between gap-4">
              <div>
                <p class="text-sm font-semibold text-gray-800">${guid}</p>
                <p class="mt-1 text-sm text-gray-600">${message}</p>
              </div>
              <span class="shrink-0 rounded-full bg-white px-2 py-1 text-xs font-semibold text-red-600">
                ${time}
              </span>
            </div>
          </div>
        `;
      })
      .join("");
  }
}

function buildDoughnutData(stats) {
  return {
    labels: ["Procesados", "Fallidos", "Pendientes"],
    datasets: [
      {
        data: [stats.procesados, stats.fallidos, stats.pendientes],
        backgroundColor: ["#22c55e", "#ef4444", "#e5e7eb"],
        borderWidth: 0,
      },
    ],
  };
}

function buildHorizontalBarData(stats) {
  return {
    labels: ["Total", "Procesados", "Fallidos"],
    datasets: [
      {
        data: [stats.total, stats.procesados, stats.fallidos],
        backgroundColor: ["#3b82f6", "#22c55e", "#ef4444"],
      },
    ],
  };
}

function renderCharts(stats) {
  const doughnutCanvas = document.getElementById("pieChart");
  const barCanvas = document.getElementById("barChart");

  if (!doughnutCanvas || !barCanvas) {
    throw new Error(
      "No se encontraron los canvas necesarios: pieChart/barChart",
    );
  }

  // --- Doughnut ---
  if (progressChart) {
    // Si ya existe, solo actualiza los datos
    progressChart.data = buildDoughnutData(stats);
    progressChart.update();
  } else {
    progressChart = new Chart(doughnutCanvas.getContext("2d"), {
      type: "doughnut",
      data: buildDoughnutData(stats),
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: "65%",
        plugins: { legend: { position: "bottom" } },
      },
    });
  }

  // --- Bar ---
  if (summaryChart) {
    summaryChart.data = buildHorizontalBarData(stats);
    summaryChart.update();
  } else {
    summaryChart = new Chart(barCanvas.getContext("2d"), {
      type: "bar",
      data: buildHorizontalBarData(stats),
      options: {
        indexAxis: "y",
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          x: { beginAtZero: true, ticks: { precision: 0 } },
        },
      },
    });
  }
}

async function cargarDatos() {
  try {
    const response = await fetch("http://localhost:3000/data.json", {
      cache: "no-store",
    });
    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }

    const payload = await response.json();
    const stats = getMigrationStats(payload);
    const meta = getMigrationMeta(payload);
    const bytesStats = getBytesStats(payload);
    renderCharts(stats);
    updateDashboardMeta(meta);
    updateBytesDashboard(bytesStats);
    console.log("Datos actualizados:", stats);
  } catch (error) {
    console.error("Error al cargar los datos de migración:", error);
  }
}

document.addEventListener("DOMContentLoaded", () => {
  cargarDatos();
  setInterval(cargarDatos, 30000);
});
