export type ReactableConversationDelivery = {
  sender: "them" | "me";
  source?: "human" | "twin";
  delivery?: {
    modality: string;
    mediaId?: string;
    fixture?: boolean;
    creatorPreview?: boolean;
  };
};

const protectedMediaIdPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isReactableDeliveredMedia(
  message: ReactableConversationDelivery,
): boolean {
  return message.sender === "them" &&
    message.source === "twin" &&
    (message.delivery?.modality === "PHOTO" ||
      message.delivery?.modality === "SHORT_VIDEO") &&
    typeof message.delivery.mediaId === "string" &&
    protectedMediaIdPattern.test(message.delivery.mediaId) &&
    message.delivery.fixture !== true &&
    message.delivery.creatorPreview !== true;
}