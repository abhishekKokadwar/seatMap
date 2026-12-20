import re
from pathlib import Path


def import_statements() -> list[str]:
    template = (Path(__file__).parents[1] / "template.yml").read_text(encoding="utf-8")
    function = template.split("  ImportFunction:", 1)[1]
    function = re.split(r"\n  [A-Za-z]+:\n", function, maxsplit=1)[0]  # up to the next resource
    policy = function.split("      Policies:", 1)[1]
    return policy.split("- Effect: Allow")[1:]


def test_import_function_is_limited_to_configured_models_and_local_project():
    statements = import_statements()
    assert len(statements) == 2
    bedrock, storage = statements
    assert "*" not in bedrock
    assert bedrock.count("Action:") == 1
    assert "Action: bedrock-mantle:CreateInference" in bedrock
    assert "bedrock-mantle:${AWS::Region}:${AWS::AccountId}:project/default" in bedrock
    condition = bedrock.split("StringEquals:", 1)[1].split("bedrock-mantle:Model:", 1)[1]
    models = [w for w in condition.split() if w not in ("-", "!Ref")]
    assert models == [
        "BedrockPhotoModel",
        "BedrockTextModel",
        "BedrockPhotoFallbackModel",
        "BedrockTextFallbackModel",
    ]


def test_import_function_reaches_only_uploaded_lists_in_its_own_bucket():
    storage = import_statements()[1]
    assert "Action: [s3:GetObject, s3:PutObject, s3:DeleteObject]" in storage
    assert "Resource: !Sub ${ImportBucket.Arn}/imports/*" in storage
    assert storage.count("*") == 1  # only the key wildcard inside imports/
