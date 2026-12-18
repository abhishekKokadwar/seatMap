from pathlib import Path


def test_import_function_is_limited_to_configured_models_and_local_project():
    template = (Path(__file__).parents[1] / "template.yml").read_text(encoding="utf-8")
    function = template.split("  ImportFunction:", 1)[1].split("  ImportWorkflow:", 1)[0]
    policy = function.split("      Policies:", 1)[1]
    assert "*" not in policy
    assert policy.count("Action:") == 1
    assert "Action: bedrock-mantle:CreateInference" in policy
    assert "bedrock-mantle:${AWS::Region}:${AWS::AccountId}:project/default" in policy
    condition = policy.split("StringEquals:", 1)[1].split("bedrock-mantle:Model:", 1)[1]
    assert condition.split() == ["-", "!Ref", "BedrockModel", "-", "!Ref", "BedrockFallbackModel"]
