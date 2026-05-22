import { ProviderRuntimeConfig } from "../../types";
import { OpenAiCompatibleAdapter } from "./openai-compatible";

export class SiliconFlowAdapter extends OpenAiCompatibleAdapter {
  public constructor(config: ProviderRuntimeConfig) {
    super(config);
  }
}
