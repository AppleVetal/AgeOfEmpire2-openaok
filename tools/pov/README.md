# POV building catalog / Каталог зданий POV

## English

The [Windows installer builder](../../windows/installer/README.txt) runs this
export automatically. The steps below are for a manual development export.

The desktop camera needs `assets/pov/buildings.pov` for the detailed 3D
buildings and moving mill sails. The flat view (**B**) uses the original
artwork. Generate the catalog locally from your own prepared game data.

1. Use a checkout named `OpenAoK-source`. Follow the [game setup](../../readme.md)
   first. Check that `assets/original` and `assets/extracted_data` are populated.
2. Copy this entire `tools/pov` folder to a new scratch directory **outside**
   the checkout, as shown below. The scripts resolve the game folder two
   levels above the working directory. Keep the two folders side by side.
3. Install Node.js (tested with 24.20.0). Run the four commands below from
   `pov-work/pov`. The export replaces the local catalog. Keep the intermediate
   images, JSON and the generated catalog out of Git.

## Русский

[Сборщик установщика Windows](../../windows/installer/README_ru.txt) выполняет
экспорт автоматически. Ниже описан ручной экспорт для разработки.

Для объёмных зданий и вращения крыльев нужен файл `assets/pov/buildings.pov`.
Режим плоских спрайтов (**B**) использует исходную графику игры.

1. Назовите папку репозитория `OpenAoK-source`. Сначала [подготовьте свою
   копию игры](../../readme_ru.md). Проверьте папки `assets/original` и
   `assets/extracted_data`.
2. Скопируйте всю папку `tools/pov` в отдельный рабочий каталог рядом с
   репозиторием по схеме ниже. Скрипты ищут папку игры на два уровня выше.
3. Установите Node.js (проверено с 24.20.0). Выполните четыре команды из
   `pov-work/pov`. Экспорт заменит локальный каталог. Промежуточные снимки,
   JSON и готовый пакет оставьте вне Git.

```text
OpenAoK-source/
  assets/
    original/
    extracted_data/
  tools/pov/
pov-work/
  pov/
    sprites.js
    batch.js
    export-pov.js
    ...
```

```sh
npm install --no-save pngjs@7.0.0 sharp@0.35.5
node sprites.js
node batch.js
node export-pov.js
```

**Check / Проверка** — 284 models / модели, 340 entries / записей.

The catalog retains all 115 original entries. Another 80 entries cover walls,
posts and gates across four styles. The remaining 145 use the map sprite ID
to select the building style and age, including 13 civilization wonders.
Of these, 34 reuse existing meshes. Export again after updating the scripts.

Для старых версий игры сохранены 115 исходных записей. Ещё 80 записей
описывают стены, башни на стыках и ворота четырёх архитектурных стилей.
В остальных 145 записях стиль и эпоха определяются по спрайту на карте.
В их число входят 13 чудес света. Для 34 записей подходят существующие модели.
После обновления исходников заново экспортируйте каталог из своих данных игры.
Run the desktop executable from the build folder with
`--windowed --pov-test --select KNGHT`. Для проверки запустите игру из
папки сборки с этими параметрами. **F8** opens a view / открывает камеру.
**Shift+F8** pins a view per unit / закрепляет окна за выделенными юнитами.

[Video / Видео · № 129, 130](../../docs/media/pov/mills.mp4)
