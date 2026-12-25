export const ENV_ALLOWLIST = [
  'APP_ORIGIN',
  'APP_TOKEN',
  'APP_TOKEN_FILE',
  'BLUR_MOCK',
  'CLEAN_UP_MOCK',
  'CUSTOM_ENDPOINT_MOCK',
  'DEMO_FIXTURES',
  'DEMO_SESSION_TOKEN',
  'E2E',
  'E2E_CAN_CHOOSE_FILES',
  'E2E_CLEAN_UP_APPLY_HOLD_MS',
  'E2E_FAST',
  'E2E_MOCK_IMAGE_FIXTURE',
  'E2E_MODEL_DOWNLOAD',
  'E2E_PRICE_DISCOUNT',
  'E2E_SLOW_MEDIA_MS',
  'E2E_TMPDIR',
  'E2E_TOOL_FAIL',
  'E2E_TOOL_FRAME_HOLD_MS',
  'E2E_TOOL_RUN_HOLD_MS',
  'EDIT_UNCHECKED',
  'FFMPEG_PATH',
  'MATTING_MOCK',
  'MLX_MOCK',
  'MLX_MOCK_RELEASE',
  'NEXT_PUBLIC_APP_VERSION',
  'NEXT_PUBLIC_E2E_BUILD',
  'NEXT_PUBLIC_E2E_FAST',
  'NEXT_PUBLIC_E2E_TIME_SCALE',
  'NEXT_RUNTIME',
  'NODE_ENV',
  'OPENROUTER_MOCK',
  'PARENT_PID',
  'PORT',
  'REMOTE_MOCK',
  'REMOTE_MOCK_MBPS',
  'RESTORE_MOCK',
  'SEGMENT_MOCK',
  'SMOOTH_MOTION_MOCK',
  'STORAGE_ROOT',
  'UNPLATFORM_ENGINE_DEVICE',
  'UNPLATFORM_ORT_MODULE',
  'UNPLATFORM_MODELS_DIR',
  'UNPLATFORM_SMOKE_FOLDER',
  'UPAI_DESKTOP',
  'UPAI_SECRETS_BACKEND',
  'UPSCALE_MOCK',
  'VIDEO_TOOL_MOCK',
]

const ALLOWED_ENV_NAMES = new Set(ENV_ALLOWLIST)
const SECRETS_DIRECTORY = /(?:^|\/)src\/server\/secrets\//

function isProcessEnvObject(node) {
  return (
    node.type === 'MemberExpression' &&
    node.object.type === 'Identifier' &&
    node.object.name === 'process' &&
    !node.computed &&
    node.property.type === 'Identifier' &&
    node.property.name === 'env'
  )
}

const envAllowlist = {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      unlisted: 'Environment variable {{name}} is not in the env allowlist.',
      dynamic: 'Read process.env with a literal name so the allowlist can check it.',
    },
  },
  create(context) {
    const filename = context.filename.replaceAll('\\', '/')

    if (SECRETS_DIRECTORY.test(filename)) {
      return {}
    }

    return {
      MemberExpression(node) {
        if (!isProcessEnvObject(node.object)) {
          return
        }

        if (!node.computed) {
          if (node.property.type === 'Identifier' && !ALLOWED_ENV_NAMES.has(node.property.name)) {
            context.report({
              node,
              messageId: 'unlisted',
              data: { name: node.property.name },
            })
          }

          return
        }

        const { property } = node

        if (property.type === 'Literal' && typeof property.value === 'string') {
          if (!ALLOWED_ENV_NAMES.has(property.value)) {
            context.report({ node, messageId: 'unlisted', data: { name: property.value } })
          }

          return
        }

        if (
          property.type === 'TemplateLiteral' &&
          property.expressions.length === 0 &&
          property.quasis.length === 1
        ) {
          const quasi = property.quasis[0]

          if (quasi) {
            const name = quasi.value.cooked ?? quasi.value.raw

            if (!ALLOWED_ENV_NAMES.has(name)) {
              context.report({ node, messageId: 'unlisted', data: { name } })
            }

            return
          }
        }

        context.report({ node, messageId: 'dynamic' })
      },
    }
  },
}

export default envAllowlist
