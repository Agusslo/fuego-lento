# Fuente de la hoja de presentación

`hoja.html` es la propuesta en PDF (`venta/hoja-de-presentacion.pdf`, copiada a `public/propuesta.pdf`). Precios, textos y plazos se cambian ahí. Usa `compu.jpg` y `celu.jpg` (capturas reducidas) y el QR de `venta/qr-fuego-lento.png`. Las tipografías vienen de Google Fonts: hace falta internet al generarla.

## Regenerar el PDF

Desde la raíz del repo, en PowerShell (solo hace falta Chrome):

```powershell
$src = (Resolve-Path venta\fuente\hoja.html).Path -replace '\\','/'
Start-Process "C:\Program Files\Google\Chrome\Application\chrome.exe" -Wait -NoNewWindow -ArgumentList '--headless','--no-pdf-header-footer','--virtual-time-budget=15000',"--user-data-dir=$env:TEMP\hoja-pdf","--print-to-pdf=$PWD\venta\hoja-de-presentacion.pdf","file:///$src"
Copy-Item venta\hoja-de-presentacion.pdf public\propuesta.pdf
```

`--user-data-dir` hace que corra aparte aunque Chrome esté abierto (si no, le pasa el pedido a esa ventana y no genera nada). Los `ERROR ... external_registry_loader` que imprime Chrome no afectan.

Antes de mandarlo, abrí el PDF y revisá que sea **una sola página** y que ningún texto quede cortado o tapado por el pie. Si algo no entra, achicá márgenes o tamaños en el `<style>` de `hoja.html`.
