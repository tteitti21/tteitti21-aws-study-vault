import { Amplify } from "aws-amplify";
import { cloudConfig } from "./config";

export function configureAmplify(): void {
  if (Object.values(cloudConfig).some((value) => value.startsWith("REPLACE_"))) {
    throw new Error("Frontend config is missing. Run npm run configure after deploying the stack.");
  }

  Amplify.configure({
    Auth: {
      Cognito: {
        userPoolId: cloudConfig.userPoolId,
        userPoolClientId: cloudConfig.userPoolClientId,
        loginWith: { email: true },
        signUpVerificationMethod: "code",
      },
    },
  });
}

