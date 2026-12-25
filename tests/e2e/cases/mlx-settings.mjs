import fs from 'node:fs/promises'
import path from 'node:path'

import { clickGenerate, confirmDialog, openApp, setPrompt } from '../lib/dom.mjs'
import {
  assert,
  BAR,
  clickIn,
  closeSettings,
  engineMessages,
  imageRecords,
  installedModel,
  KLEIN,
  MLX_VERSION,
  openDialog,
  openEngineSettings,
  openImageTab,
  poll,
  pressSlider,
  SECTION,
  switchOn,
  WAIT_MS,
  waitEngine,
  waitGone,
  waitModel,
  waitText,
  withMlx,
} from '../lib/mlx.mjs'
import { weightFile } from '../lib/mlx-sites.mjs'

const MB = 1_000_000

/** What tells the check that an mflux save is FLUX.2 klein. */
const KLEIN_TENSORS = [
  'double_stream_modulation_img.linear.weight',
  'single_stream_modulation.linear.weight',
  'x_embedder.weight',
]

const REPO_ID = 'e2e/model-4bit'
const MODEL_ID = 'e2e-model-4bit'
const UNKNOWN_REPO = { id: 'e2e/unknown-model', folder: 'e2e-unknown-model' }
const ADD_BUTTON = 'Agree and download'
const QUESTION = 'I will not use it for anything harmful'
const TERMS_TEXT = 'Please agree to the rules of this author.'
const LORA_PAGE = { id: 123456, versionId: 654321, name: 'Soft light' }

function kleinRepo(extra = {}) {
  const header = {
    names: KLEIN_TENSORS,
    metadata: { mflux_version: '0.25.0', quantization_level: '4' },
  }

  return {
    sha: 'b'.repeat(40),
    base: KLEIN,
    files: {
      'transformer/0.safetensors': weightFile(4 * MB, header),
      'text_encoder/0.safetensors': weightFile(MB, header),
      'vae/0.safetensors': weightFile(MB, header),
      'tokenizer/tokenizer.json': Buffer.from('{}'),
    },
    ...extra,
  }
}

function weightRequests(sites) {
  return sites.requests.filter((request) => {
    return request.pathname.endsWith('/transformer/0.safetensors')
  })
}

async function checkLink(driver, dialog, link) {
  const input = `${dialog} input[placeholder]`

  await driver.evaluate(`document.querySelector('${input}').select()`)
  await driver.typeInto(input, link)
  await clickIn(driver, dialog, 'Check')
}

async function isConfirmDisabled(driver, dialog, label) {
  return driver.evaluate(`(() => {
    const button = [...document.querySelectorAll('${dialog} button')].find((node) => node.innerText.trim() === ${JSON.stringify(label)})
    return button?.disabled ?? null
  })()`)
}

/** Terms, license, a pause in the middle, and the model in the picker at the end. */
async function addModel(context) {
  const terms = {
    extra_gated_prompt: TERMS_TEXT,
    extra_gated_fields: { [QUESTION]: 'checkbox' },
  }

  const options = {
    prepare: ({ sites }) => {
      sites.addRepo(REPO_ID, kleinRepo({ terms, base: 'speridlabs/iris-3b' }))
    },
  }

  await withMlx(context, options, async (own) => {
    const { driver, server, sites } = own

    await server.api('/api/settings/secrets', {
      method: 'PUT',
      body: JSON.stringify({ values: { HUGGINGFACE_TOKEN: 'hf_e2eStandIn' } }),
    })
    await openApp(own)
    await openEngineSettings(driver)
    await clickIn(driver, SECTION, 'Add model')

    const dialog = await openDialog(driver, 'Add model')

    await checkLink(driver, dialog, `huggingface.co/${REPO_ID}`)
    await waitText(driver, `${dialog} [data-mlx-check="limited"]`, 'after you agree to the terms')
    await waitText(driver, `${dialog} [data-mlx-terms="open"]`, TERMS_TEXT)
    await switchOn(driver, dialog, 'I have read the license')

    assert(await isConfirmDisabled(driver, dialog, ADD_BUTTON), 'A question was left open')
    assert(sites.answers.length === 0, 'The app agreed before the user did')

    await switchOn(driver, dialog, QUESTION)
    sites.hold()
    await clickIn(driver, dialog, ADD_BUTTON)
    await waitGone(driver, dialog)

    assert(sites.answers.length === 1, 'The terms were not accepted exactly once')
    assert(sites.answers[0][QUESTION] === 'on', 'The answer did not reach the author')

    await waitModel(driver, MODEL_ID, 'downloading')
    await waitText(driver, `[data-mlx-model="${MODEL_ID}"]`, '1.9 MB of')
    await clickIn(driver, `[data-mlx-model="${MODEL_ID}"]`, 'Pause download')
    await waitModel(driver, MODEL_ID, 'paused')
    sites.release()
    await clickIn(driver, `[data-mlx-model="${MODEL_ID}"]`, 'Resume download')
    await waitModel(driver, MODEL_ID, 'installed')

    const last = weightRequests(sites).at(-1)

    assert(/^bytes=[1-9]\d*-$/.test(last.range ?? ''), `Resume started again: ${last.range}`)

    await clickIn(driver, SECTION, 'Add model')

    const again = await openDialog(driver, 'Add model')

    await checkLink(driver, again, `huggingface.co/${REPO_ID}`)
    await waitText(driver, again, 'You already have these files')
    await clickIn(driver, again, 'Cancel')
    await waitGone(driver, again)
    await closeSettings(driver)
    await openImageTab(own, 'Iris')
  })
}

async function putFiles(storageRoot, { folder, files }) {
  for (const [name, bytes] of Object.entries(files)) {
    const file = path.join(storageRoot, 'engines/mlx-models', folder, 'files', name)

    await fs.mkdir(path.dirname(file), { recursive: true })
    await fs.writeFile(file, bytes)
  }
}

/** Files somebody copied into the folder are checked and used, not fetched again. */
async function filesOnDisk(context) {
  const repo = kleinRepo()

  const unknown = {
    sha: 'c'.repeat(40),
    base: 'e2e/nobody-knows',
    files: { 'model.safetensors': weightFile(MB) },
  }

  const prepare = async ({ sites, storageRoot }) => {
    sites.addRepo(REPO_ID, repo)
    sites.addRepo(UNKNOWN_REPO.id, unknown)
    await putFiles(storageRoot, { folder: MODEL_ID, files: repo.files })
    await putFiles(storageRoot, { folder: UNKNOWN_REPO.folder, files: unknown.files })
  }

  await withMlx(context, { prepare }, async (own) => {
    const { driver, sites } = own

    await openApp(own)
    await openEngineSettings(driver)
    await clickIn(driver, SECTION, 'Add model')

    const dialog = await openDialog(driver, 'Add model')

    // The app cannot tell what this one is, and still knows that its files are here.
    await checkLink(driver, dialog, `huggingface.co/${UNKNOWN_REPO.id}`)
    await waitText(driver, `${dialog} [data-mlx-check="unproven"]`, 'Already on this Mac')

    await checkLink(driver, dialog, `huggingface.co/${REPO_ID}`)
    await waitText(driver, `${dialog} [data-mlx-check="works"]`, 'Already on this Mac')
    await switchOn(driver, dialog, 'I have read the license')
    await clickIn(driver, dialog, 'Download')
    await waitModel(driver, MODEL_ID, 'installed')

    const downloads = weightRequests(sites).filter((request) => {
      return !/^bytes=\d+-\d+$/.test(request.range ?? '')
    })

    assert(downloads.length === 0, 'Files that were there were downloaded again')
  })
}

/** An add-on at half strength and a changed number of steps have to arrive at the engine. */
async function addOnsAndSettings(context) {
  const model = installedModel('small-model')

  const options = {
    models: [model],
    prepare: ({ sites }) => {
      sites.addCivitaiLora({ ...LORA_PAGE, baseModel: 'Flux.2 Klein 4B', bytes: weightFile(MB) })
    },
  }

  await withMlx(context, options, async (own) => {
    const { driver, server, storageRoot } = own
    const row = `[data-mlx-model="${model.id}"]`

    await openApp(own)
    await openEngineSettings(driver)
    await clickIn(driver, row, 'Add LoRA')

    const dialog = await openDialog(driver, 'Add LoRA')

    await checkLink(driver, dialog, `civitai.com/models/${String(LORA_PAGE.id)}`)
    await waitText(driver, dialog, 'Terms on Civitai')
    await switchOn(driver, dialog, 'I have read the license')
    await clickIn(driver, dialog, 'Download')
    await waitGone(driver, dialog)

    const lora = await poll(async () => {
      const { models } = await server.api('/api/mlx')

      return (
        models.find((item) => {
          return item.lora !== null && item.state === 'installed'
        }) ?? null
      )
    }, 'the installed LoRA')

    await clickIn(driver, row, 'Model settings')

    const settings = await openDialog(driver, 'Model settings')

    await pressSlider(driver, 'Steps', 'ArrowRight')
    await waitText(driver, settings, 'Use standard')
    await clickIn(driver, settings, 'Save')
    await waitGone(driver, settings)
    await closeSettings(driver)

    const saved = await server.api('/api/mlx')
    const { steps } = saved.models.find((item) => {
      return item.id === model.id
    }).settings

    await openImageTab(own, model.name)
    await clickIn(driver, BAR, 'LoRA strengths')
    await pressSlider(driver, `${lora.name} strength`, 'End')

    for (let press = 0; press < 10; press += 1) {
      await pressSlider(driver, `${lora.name} strength`, 'ArrowLeft')
    }

    await waitText(driver, `[data-strength="${lora.id}"]`, '50%')
    await driver.pressKey('Escape')
    await waitText(driver, BAR, 'LoRA 1')
    await setPrompt(driver, 'a red wall')
    await clickGenerate(driver)

    const [message] = await poll(async () => {
      const messages = await engineMessages(storageRoot, 'generate')

      return messages.length > 0 ? messages : null
    }, 'the run')

    const [load] = await engineMessages(storageRoot, 'load')

    assert(load.loras.length === 1, `The engine got ${String(load.loras.length)} add-ons`)
    assert(load.loras[0].scale === 0.5, `The strength is ${String(load.loras[0].scale)}`)
    assert(load.loras[0].path.includes(lora.id), 'The engine got another file')
    assert(
      steps !== null && message.steps === steps,
      `The engine got ${String(message.steps)} steps`,
    )
  })
}

/** Absent, installing, failed on a damaged file, installed by a retry, and removed again. */
async function engineInstall(context) {
  await withMlx(context, { engineVersion: null }, async (own) => {
    const { driver, sites, archive } = own

    sites.setEngine(Buffer.alloc(archive.length))
    sites.hold()
    await openApp(own)
    await openEngineSettings(driver)
    await waitEngine(driver, 'absent')
    await waitText(driver, SECTION, 'Not installed')
    await clickIn(driver, SECTION, 'Download')
    await waitEngine(driver, 'installing')
    await driver.waitFor(
      `window.__e2e.exists('[aria-label="Engine download progress"]')`,
      WAIT_MS,
      'the progress of the engine',
    )
    sites.release()
    await waitEngine(driver, 'failed')
    await waitText(driver, SECTION, 'The engine file is damaged')

    sites.setEngine(archive)
    await clickIn(driver, SECTION, 'Download')
    await waitEngine(driver, 'installed')
    await waitText(driver, SECTION, 'No models yet.')

    await clickIn(driver, `${SECTION} [data-mlx-engine-state]`, 'Remove')
    await confirmDialog(driver, 'Remove the engine?', 'Remove')
    await waitEngine(driver, 'absent')
  })
}

/** A new app replaces the engine of an old one by itself and keeps the models working. */
async function engineUpdate(context) {
  const model = installedModel('small-model')

  await withMlx(context, { engineVersion: '0.0.1', models: [model] }, async (own) => {
    const { driver, server, storageRoot } = own

    await openApp(own)
    await openEngineSettings(driver)
    await waitEngine(driver, 'installed')
    await waitText(driver, SECTION, `v${MLX_VERSION}`)
    await closeSettings(driver)

    const versions = await fs.readdir(path.join(storageRoot, 'engines/mlx'))

    assert(versions.join() === MLX_VERSION, `Engines on disk: ${versions.join()}`)

    await openImageTab(own, model.name)
    await setPrompt(driver, 'a red wall')
    await clickGenerate(driver)
    await poll(async () => {
      const [record] = await imageRecords(server)

      return record?.status === 'completed' ? record : null
    }, 'a picture from the new engine')
  })
}

/** Computers that cannot run the engine see nothing of it. */
async function engineUnsupported(context) {
  const serverEnv = { MLX_MOCK: null, E2E_MLX_OLD_MACOS: '1' }

  await withMlx(context, { engineVersion: null, serverEnv }, async (own) => {
    const { driver, server } = own
    const { engine } = await server.api('/api/mlx')

    assert(engine.state === 'unsupported', `The engine is ${engine.state}`)
    assert(engine.reason !== null, 'An unsupported engine gives no reason')

    await openApp(own)
    await driver.clickLabel('Settings')
    await driver.waitFor(`window.__e2e.exists('[data-engine-section]')`, WAIT_MS, 'Settings')
    await driver.waitForIdle()

    assert(
      await driver.evaluate(`!window.__e2e.exists('${SECTION}')`),
      'The MLX section shows on a computer that cannot run it',
    )
  })
}

export const widths = [1440]

export const globs = [
  'src/core/mlx/**',
  'src/server/mlx/**',
  'src/features/settings/Mlx*',
  'src/features/settings/mlx-*',
  'src/features/settings/use-mlx*',
  'src/features/generator/options/Lora*',
  'src/features/image-generator/options/ImageLocalOptions.tsx',
  'tests/e2e/lib/mlx*',
]

export const mlxSettingsCases = [
  { name: 'mlx/add-model', run: addModel, needsSeed: false },
  { name: 'mlx/files-on-disk', run: filesOnDisk, needsSeed: false },
  { name: 'mlx/add-ons-and-settings', run: addOnsAndSettings, needsSeed: false },
  { name: 'mlx/engine-install', run: engineInstall, needsSeed: false },
  { name: 'mlx/engine-update', run: engineUpdate, needsSeed: false },
  { name: 'mlx/engine-unsupported', run: engineUnsupported, needsSeed: false },
]
