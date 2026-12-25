import { isOneOf } from '@/core/guards'
import { MODEL_SITES, type ModelSite, type ModelSiteConnectResponse } from '@/core/model-sites'
import { HttpError } from '@/server/errors'
import { errorResponse, jsonResponse } from '@/server/http'
import {
  cancelConnect,
  connectSite,
  disconnect,
  modelSitesStatus,
} from '@/server/model-sites/connect'
import { assertLocalRequest } from '@/server/request-guard'
import { secretsReadyForRead } from '@/server/secrets'

interface SiteParams {
  site: string
}

interface SiteContext {
  params: Promise<SiteParams>
}

async function siteOf(context: SiteContext): Promise<ModelSite> {
  const { site } = await context.params

  if (!isOneOf(MODEL_SITES, site)) {
    throw new HttpError(404, 'Unknown site')
  }

  return site
}

/** Starts a sign-in. The answer is the page to open in the user's own browser. */
export async function POST(request: Request, context: SiteContext) {
  try {
    assertLocalRequest(request)
    await secretsReadyForRead()
    const body: ModelSiteConnectResponse = { url: await connectSite(await siteOf(context)) }

    return jsonResponse(body)
  } catch (error) {
    return errorResponse(error)
  }
}

/** Ends a sign-in, or the wait for one. */
export async function DELETE(request: Request, context: SiteContext) {
  try {
    assertLocalRequest(request)
    const site = await siteOf(context)

    await secretsReadyForRead()
    cancelConnect()
    await disconnect(site)

    return jsonResponse(modelSitesStatus())
  } catch (error) {
    return errorResponse(error)
  }
}
