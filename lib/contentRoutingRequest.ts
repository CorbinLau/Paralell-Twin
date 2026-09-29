import { getDb } from "./db";
import { recordCreatorContentDemand } from "./creatorContentDemand";
import {
  routeCreatorMedia,
  type ContentRoutingRequest,
  type ContentRoutingResult,
} from "./contentRouting";

export type CreatorMediaRoutingRequest = ContentRoutingRequest & {
  creatorPreview: boolean;
};

type CreatorContentDemandInput = {
  creatorId: string;
  relationshipId: string;
  theme: string;
  mediaType: ContentRoutingRequest["requestedMediaType"];
};

export type CreatorMediaRoutingDependencies = {
  routeCreatorMedia: (request: ContentRoutingRequest) => Promise<ContentRoutingResult>;
  recordCreatorContentDemand: (input: CreatorContentDemandInput) => Promise<void>;
};

const defaultDependencies: CreatorMediaRoutingDependencies = {
  routeCreatorMedia,
  recordCreatorContentDemand: (input) => recordCreatorContentDemand(getDb(), input),
};

export async function routeCreatorMediaWithDemand(
  request: CreatorMediaRoutingRequest,
  dependencies: CreatorMediaRoutingDependencies = defaultDependencies,
): Promise<ContentRoutingResult> {
  const { creatorPreview, ...routingRequest } = request;
  const result = await dependencies.routeCreatorMedia(routingRequest);

  if (!creatorPreview && result.status === "NO_MATCH") {
    await dependencies.recordCreatorContentDemand({
      creatorId: request.creatorId,
      relationshipId: request.relationshipId,
      theme: request.requestedTheme,
      mediaType: request.requestedMediaType,
    }).catch((error) => {
      console.error("Could not record Creator content demand.", error);
    });
  }

  return result;
}