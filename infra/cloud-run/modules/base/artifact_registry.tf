# infra/cloud-run/modules/artifact_registry.tf
# Artifact Registry リポジトリ
resource "google_artifact_registry_repository" "main" {
  depends_on    = [google_project_service.required_apis]
  location      = var.region
  repository_id = var.repository_id
  description   = "Docker repository for ${var.environment} environment"
  format        = "DOCKER"

  labels = {
    environment = var.environment
    project     = "msbs-next"
  }

  # 1. 新しいイメージを、古くても残す。
  # 1回のビルドで3件（index と、タグの無い manifest 2件）が登録される。
  cleanup_policies {
    id     = "keep-latest-versions"
    action = "KEEP"
    most_recent_versions {
      keep_count = 15
    }
  }

  # 2. タグのないイメージ（古いlatestなど）を削除
  cleanup_policies {
    id     = "delete-untagged"
    action = "DELETE"
    condition {
      tag_state = "UNTAGGED"
    }
  }

  # 3. 7日以上経過したイメージを削除
  cleanup_policies {
    id     = "delete-old-images"
    action = "DELETE"
    condition {
      older_than = "604800s" # 7日を秒で指定
    }
  }
}