"""管理者専用マスター機体 CRUD API のユニットテスト."""

import json
import os

import pytest
from fastapi import status
from fastapi.testclient import TestClient

# テスト用APIキーを強制的に設定（.env からの load_dotenv より後に評価される conftest より
# 先に上書きするため setdefault ではなく直接代入を使用）
os.environ["ADMIN_API_KEY"] = "test_admin_key_12345"

from app.core import gamedata as gd
from main import app

ADMIN_KEY = "test_admin_key_12345"
HEADERS = {"X-API-Key": ADMIN_KEY}

SAMPLE_MS = {
    "id": "test_gm",
    "name": "RGM-79 GM (Test)",
    "price": 500,
    "faction": "FEDERATION",
    "description": "テスト用GM。",
    "specs": {
        "max_hp": 750,
        "armor": 45,
        "mobility": 1.1,
        "sensor_range": 520.0,
        "beam_resistance": 0.1,
        "physical_resistance": 0.15,
        "melee_aptitude": 0.9,
        "shooting_aptitude": 1.1,
        "accuracy_bonus": 2.0,
        "evasion_bonus": 0.0,
        "acceleration_bonus": 1.0,
        "turning_bonus": 1.0,
        "weapons": [
            {
                "id": "test_beam_spray_gun",
                "name": "Test Beam Spray Gun",
                "power": 120,
                "range": 450,
                "accuracy": 65,
                "type": "BEAM",
                "optimal_range": 320.0,
                "decay_rate": 0.09,
                "is_melee": False,
            }
        ],
    },
}


@pytest.fixture(autouse=True)
def patch_data_dir(monkeypatch: pytest.MonkeyPatch):
    """各テスト前にキャッシュをリセットして DB シードが反映されるようにする."""
    # DB からロードするため _DATA_DIR パッチは不要になったが、
    # backgrounds.json 用に _DATA_DIR は残す。
    # キャッシュのリセットのみ行う。
    monkeypatch.setattr(gd, "_shop_listings_cache", None)
    monkeypatch.setattr(gd, "_cache_expires_at", None)

    yield

    # テスト後にキャッシュをリセット
    monkeypatch.setattr(gd, "_shop_listings_cache", None)
    monkeypatch.setattr(gd, "_cache_expires_at", None)


@pytest.fixture(name="client_admin")
def client_admin_fixture(session):
    """管理者テスト用クライアント（DBセッションオーバーライド付き）."""
    from app.db import get_session

    def get_session_override():
        return session

    app.dependency_overrides[get_session] = get_session_override
    client = TestClient(app)
    yield client
    app.dependency_overrides.clear()


# ===================== 認証テスト =====================


def test_list_requires_auth(client_admin):
    """認証なしで一覧取得するとき 422 が返ること（ヘッダーなし＝FastAPIバリデーションエラー）."""
    response = client_admin.get("/api/admin/mobile-suits")
    # X-API-Key ヘッダーが必須のため、未指定時は FastAPI が 422 を返す
    assert response.status_code in (status.HTTP_401_UNAUTHORIZED, 422)


def test_list_wrong_key(client_admin):
    """不正なAPIキーで 401 が返ること."""
    response = client_admin.get(
        "/api/admin/mobile-suits", headers={"X-API-Key": "wrong_key"}
    )
    assert response.status_code == status.HTTP_401_UNAUTHORIZED


# ===================== GET 一覧 =====================


def test_list_master_mobile_suits(client_admin):
    """GET /api/admin/mobile-suits が全機体を返すこと."""
    response = client_admin.get("/api/admin/mobile-suits", headers=HEADERS)
    assert response.status_code == status.HTTP_200_OK
    data = response.json()
    assert isinstance(data, list)
    assert len(data) > 0
    # 各エントリーのフィールド確認
    first = data[0]
    assert "id" in first
    assert "name" in first
    assert "price" in first
    assert "specs" in first
    assert "weapons" in first["specs"]


# ===================== POST 新規追加 =====================


def test_create_master_mobile_suit(client_admin):
    """POST /api/admin/mobile-suits で新規機体を追加できること."""
    response = client_admin.post(
        "/api/admin/mobile-suits", json=SAMPLE_MS, headers=HEADERS
    )
    assert response.status_code == status.HTTP_201_CREATED
    data = response.json()
    assert data["id"] == "test_gm"
    assert data["name"] == "RGM-79 GM (Test)"
    assert data["specs"]["max_hp"] == 750

    # GET で確認
    list_response = client_admin.get("/api/admin/mobile-suits", headers=HEADERS)
    ids = [item["id"] for item in list_response.json()]
    assert "test_gm" in ids


def test_create_duplicate_id_returns_409(client_admin):
    """既存 id を登録しようとすると 409 が返ること."""
    # 最初の追加
    client_admin.post("/api/admin/mobile-suits", json=SAMPLE_MS, headers=HEADERS)
    # 重複追加
    response = client_admin.post(
        "/api/admin/mobile-suits", json=SAMPLE_MS, headers=HEADERS
    )
    assert response.status_code == status.HTTP_409_CONFLICT


def test_create_invalid_id_returns_422(client_admin):
    """スネークケース以外の id は 422 が返ること."""
    invalid = {**SAMPLE_MS, "id": "Invalid-ID"}
    response = client_admin.post(
        "/api/admin/mobile-suits", json=invalid, headers=HEADERS
    )
    assert response.status_code == status.HTTP_422_UNPROCESSABLE_ENTITY


def test_create_empty_weapons_returns_422(client_admin):
    """Weapons が空の場合は 422 が返ること."""
    no_weapons = json.loads(json.dumps(SAMPLE_MS))
    no_weapons["id"] = "no_weapons_ms"
    no_weapons["specs"]["weapons"] = []
    response = client_admin.post(
        "/api/admin/mobile-suits", json=no_weapons, headers=HEADERS
    )
    assert response.status_code == status.HTTP_422_UNPROCESSABLE_ENTITY


# ===================== PUT 更新 =====================


def test_update_master_mobile_suit(client_admin):
    """PUT /api/admin/mobile-suits/{id} で機体を更新できること."""
    # 先に追加
    client_admin.post("/api/admin/mobile-suits", json=SAMPLE_MS, headers=HEADERS)

    update_payload = {
        "name": "RGM-79 GM (Updated)",
        "price": 600,
    }
    response = client_admin.put(
        "/api/admin/mobile-suits/test_gm",
        json=update_payload,
        headers=HEADERS,
    )
    assert response.status_code == status.HTTP_200_OK
    data = response.json()
    assert data["name"] == "RGM-79 GM (Updated)"
    assert data["price"] == 600


def test_update_nonexistent_returns_404(client_admin):
    """存在しない id を更新しようとすると 404 が返ること."""
    response = client_admin.put(
        "/api/admin/mobile-suits/nonexistent_id",
        json={"name": "Ghost"},
        headers=HEADERS,
    )
    assert response.status_code == status.HTTP_404_NOT_FOUND


def test_update_empty_weapons_returns_422(client_admin):
    """specs.weapons を空にしようとすると 422 が返ること."""
    client_admin.post("/api/admin/mobile-suits", json=SAMPLE_MS, headers=HEADERS)

    update_with_empty_weapons = {
        "specs": {**SAMPLE_MS["specs"], "weapons": []},
    }
    response = client_admin.put(
        "/api/admin/mobile-suits/test_gm",
        json=update_with_empty_weapons,
        headers=HEADERS,
    )
    assert response.status_code == status.HTTP_422_UNPROCESSABLE_ENTITY


# ===================== DELETE 削除 =====================


def test_delete_master_mobile_suit(client_admin):
    """DELETE /api/admin/mobile-suits/{id} で機体を削除できること."""
    client_admin.post("/api/admin/mobile-suits", json=SAMPLE_MS, headers=HEADERS)

    response = client_admin.delete("/api/admin/mobile-suits/test_gm", headers=HEADERS)
    assert response.status_code == status.HTTP_204_NO_CONTENT

    # 削除後は一覧にない
    list_response = client_admin.get("/api/admin/mobile-suits", headers=HEADERS)
    ids = [item["id"] for item in list_response.json()]
    assert "test_gm" not in ids


def test_delete_nonexistent_returns_404(client_admin):
    """存在しない id を削除しようとすると 404 が返ること."""
    response = client_admin.delete(
        "/api/admin/mobile-suits/nonexistent_id", headers=HEADERS
    )
    assert response.status_code == status.HTTP_404_NOT_FOUND


def test_delete_referenced_returns_409(client_admin, session):
    """ショップ在庫で参照されている機体を削除しようとすると 409 が返ること."""
    from app.models.models import MobileSuit, Vector3, Weapon

    # 先にマスターに追加
    client_admin.post("/api/admin/mobile-suits", json=SAMPLE_MS, headers=HEADERS)

    # DB に同名機体を登録（ショップ在庫に存在する状態を再現）
    owned_ms = MobileSuit(
        name=SAMPLE_MS["name"],
        max_hp=750,
        current_hp=750,
        armor=45,
        mobility=1.1,
        position=Vector3(x=0, y=0, z=0),
        weapons=[Weapon(id="w1", name="Weapon", power=100, range=400, accuracy=60)],
        side="PLAYER",
        user_id="user_test",
    )
    session.add(owned_ms)
    session.commit()

    response = client_admin.delete("/api/admin/mobile-suits/test_gm", headers=HEADERS)
    assert response.status_code == status.HTTP_409_CONFLICT


# ===================== DB 永続化テスト =====================


def test_create_persists_to_db(client_admin, session):
    """POST で追加した機体が DB に書き込まれること."""
    client_admin.post("/api/admin/mobile-suits", json=SAMPLE_MS, headers=HEADERS)

    from app.models.models import MasterMobileSuit

    record = session.get(MasterMobileSuit, "test_gm")
    assert record is not None
    assert record.name == SAMPLE_MS["name"]


def test_delete_persists_to_db(client_admin, session):
    """DELETE した機体が DB からも消えること."""
    from sqlmodel import select

    client_admin.post("/api/admin/mobile-suits", json=SAMPLE_MS, headers=HEADERS)
    client_admin.delete("/api/admin/mobile-suits/test_gm", headers=HEADERS)

    from app.models.models import MasterMobileSuit

    # select で最新状態を問い合わせる（identity map のキャッシュを回避）
    session.expire_all()
    record = session.exec(
        select(MasterMobileSuit).where(MasterMobileSuit.id == "test_gm")
    ).first()
    assert record is None


# ===================== 型番/日本語名/武器スロット数/ビームジェネレータLv =====================


def test_create_with_new_fields(client_admin):
    """POST で model_number/name_ja/weapon_slot_count/beam_generator_lv を保存できること."""
    payload = {
        **SAMPLE_MS,
        "name_ja": "ジム",
        "model_number": "RGM-79",
        "weapon_slot_count": 2,
        "beam_generator_lv": 1,
    }
    response = client_admin.post(
        "/api/admin/mobile-suits", json=payload, headers=HEADERS
    )
    assert response.status_code == status.HTTP_201_CREATED
    data = response.json()
    assert data["name_ja"] == "ジム"
    assert data["model_number"] == "RGM-79"
    assert data["weapon_slot_count"] == 2
    assert data["beam_generator_lv"] == 1


def test_create_defaults_for_new_fields(client_admin):
    """新フィールドを指定しない場合、既定値 (name_ja='', model_number='', weapon_slot_count=1, beam_generator_lv=0) が使われること."""
    response = client_admin.post(
        "/api/admin/mobile-suits", json=SAMPLE_MS, headers=HEADERS
    )
    assert response.status_code == status.HTTP_201_CREATED
    data = response.json()
    assert data["name_ja"] == ""
    assert data["model_number"] == ""
    assert data["weapon_slot_count"] == 1
    assert data["beam_generator_lv"] == 0


def test_create_with_flavor_text(client_admin):
    """POST で flavor_text を保存できること（Issue #483）."""
    payload = {
        **SAMPLE_MS,
        "flavor_text": "「見た目より頼れる相棒だ」",
    }
    response = client_admin.post(
        "/api/admin/mobile-suits", json=payload, headers=HEADERS
    )
    assert response.status_code == status.HTTP_201_CREATED
    data = response.json()
    assert data["flavor_text"] == "「見た目より頼れる相棒だ」"


def test_create_default_flavor_text_is_none(client_admin):
    """flavor_text を指定しない場合、既定値 None が使われること."""
    response = client_admin.post(
        "/api/admin/mobile-suits", json=SAMPLE_MS, headers=HEADERS
    )
    assert response.status_code == status.HTTP_201_CREATED
    assert response.json()["flavor_text"] is None


def test_update_flavor_text(client_admin):
    """PUT で flavor_text を更新できること."""
    client_admin.post("/api/admin/mobile-suits", json=SAMPLE_MS, headers=HEADERS)

    response = client_admin.put(
        "/api/admin/mobile-suits/test_gm",
        json={"flavor_text": "更新後のフレーバーテキスト"},
        headers=HEADERS,
    )
    assert response.status_code == status.HTTP_200_OK
    assert response.json()["flavor_text"] == "更新後のフレーバーテキスト"


def test_create_weapon_count_exceeds_slot_returns_422(client_admin):
    """武器数が weapon_slot_count を超える場合は 422 が返ること."""
    payload = json.loads(json.dumps(SAMPLE_MS))
    payload["id"] = "too_many_weapons_ms"
    payload["weapon_slot_count"] = 1
    payload["specs"]["weapons"].append(
        {
            "id": "test_beam_saber",
            "name": "Test Beam Saber",
            "power": 200,
            "range": 50,
            "accuracy": 90,
            "type": "PHYSICAL",
            "optimal_range": 30.0,
            "decay_rate": 0.0,
            "is_melee": True,
        }
    )
    response = client_admin.post(
        "/api/admin/mobile-suits", json=payload, headers=HEADERS
    )
    assert response.status_code == status.HTTP_422_UNPROCESSABLE_ENTITY


def test_create_beam_weapon_exceeds_generator_lv_returns_422(client_admin):
    """BEAM武器の要求Lvが beam_generator_lv を超える場合は 422 が返ること."""
    payload = json.loads(json.dumps(SAMPLE_MS))
    payload["id"] = "beam_lv_over_ms"
    payload["beam_generator_lv"] = 0
    payload["specs"]["weapons"][0]["required_beam_generator_lv"] = 2
    response = client_admin.post(
        "/api/admin/mobile-suits", json=payload, headers=HEADERS
    )
    assert response.status_code == status.HTTP_422_UNPROCESSABLE_ENTITY


def test_create_beam_weapon_within_generator_lv_succeeds(client_admin):
    """BEAM武器の要求Lvが beam_generator_lv 以下の場合は成功すること."""
    payload = json.loads(json.dumps(SAMPLE_MS))
    payload["id"] = "beam_lv_ok_ms"
    payload["beam_generator_lv"] = 2
    payload["specs"]["weapons"][0]["required_beam_generator_lv"] = 2
    response = client_admin.post(
        "/api/admin/mobile-suits", json=payload, headers=HEADERS
    )
    assert response.status_code == status.HTTP_201_CREATED


def test_update_weapon_slot_count_below_current_weapon_count_returns_422(
    client_admin,
):
    """既存の武器数を下回る weapon_slot_count への更新は 422 が返ること."""
    payload = json.loads(json.dumps(SAMPLE_MS))
    payload["weapon_slot_count"] = 2
    payload["specs"]["weapons"].append(
        {
            "id": "test_beam_saber",
            "name": "Test Beam Saber",
            "power": 200,
            "range": 50,
            "accuracy": 90,
            "type": "PHYSICAL",
            "optimal_range": 30.0,
            "decay_rate": 0.0,
            "is_melee": True,
        }
    )
    client_admin.post("/api/admin/mobile-suits", json=payload, headers=HEADERS)

    response = client_admin.put(
        "/api/admin/mobile-suits/test_gm",
        json={"weapon_slot_count": 1},
        headers=HEADERS,
    )
    assert response.status_code == status.HTTP_422_UNPROCESSABLE_ENTITY


def test_update_beam_generator_lv_below_existing_weapon_requirement_returns_422(
    client_admin,
):
    """既存のBEAM武器の要求Lvを上回れないbeam_generator_lvへの更新は 422 が返ること."""
    payload = json.loads(json.dumps(SAMPLE_MS))
    payload["beam_generator_lv"] = 3
    payload["specs"]["weapons"][0]["required_beam_generator_lv"] = 3
    client_admin.post("/api/admin/mobile-suits", json=payload, headers=HEADERS)

    response = client_admin.put(
        "/api/admin/mobile-suits/test_gm",
        json={"beam_generator_lv": 1},
        headers=HEADERS,
    )
    assert response.status_code == status.HTTP_422_UNPROCESSABLE_ENTITY


# ===================== 設計図マスター =====================


def test_create_master_mobile_suit_creates_standard_blueprint(client_admin, session):
    """機体マスターを作成すると、標準配備の設計図マスターも作成されること."""
    from app.models.models import MasterBlueprint

    client_admin.post("/api/admin/mobile-suits", json=SAMPLE_MS, headers=HEADERS)

    blueprint = session.get(MasterBlueprint, "mobile_suit:test_gm")
    assert blueprint is not None
    assert blueprint.target_type == "MOBILE_SUIT"
    assert blueprint.target_id == "test_gm"
    assert blueprint.is_standard_issue is True
    assert blueprint.duplicate_credit_value == 100  # 500 の 20%


def test_delete_master_mobile_suit_deletes_blueprint(client_admin, session):
    """機体マスターを削除すると、設計図マスターも削除されること."""
    from app.models.models import MasterBlueprint

    client_admin.post("/api/admin/mobile-suits", json=SAMPLE_MS, headers=HEADERS)
    client_admin.delete("/api/admin/mobile-suits/test_gm", headers=HEADERS)

    session.expire_all()
    assert session.get(MasterBlueprint, "mobile_suit:test_gm") is None


def test_list_master_mobile_suits_includes_blueprint(client_admin):
    """GET 一覧の各機体に設計図設定が含まれること."""
    client_admin.post("/api/admin/mobile-suits", json=SAMPLE_MS, headers=HEADERS)

    response = client_admin.get("/api/admin/mobile-suits", headers=HEADERS)

    entry = next(ms for ms in response.json() if ms["id"] == "test_gm")
    assert entry["blueprint"] == {
        "is_standard_issue": True,
        "duplicate_credit_value": 100,
        "tech_requirements": [],
    }


def test_list_master_mobile_suits_without_blueprint_returns_default(
    client_admin, session
):
    """設計図マスターが無い機体は、作成時と同じ初期値で返ること."""
    from app.models.models import MasterBlueprint

    client_admin.post("/api/admin/mobile-suits", json=SAMPLE_MS, headers=HEADERS)
    session.delete(session.get(MasterBlueprint, "mobile_suit:test_gm"))
    session.commit()

    response = client_admin.get("/api/admin/mobile-suits", headers=HEADERS)

    entry = next(ms for ms in response.json() if ms["id"] == "test_gm")
    assert entry["blueprint"] == {
        "is_standard_issue": True,
        "duplicate_credit_value": 100,
        "tech_requirements": [],
    }


def test_create_master_mobile_suit_with_blueprint(client_admin, session):
    """作成時に設計図設定を指定すると、その値で設計図マスターが作成されること."""
    from app.models.models import MasterBlueprint

    payload = {
        **SAMPLE_MS,
        "blueprint": {"is_standard_issue": False, "duplicate_credit_value": 250},
    }
    response = client_admin.post(
        "/api/admin/mobile-suits", json=payload, headers=HEADERS
    )

    assert response.status_code == status.HTTP_201_CREATED
    assert response.json()["blueprint"] == {
        "is_standard_issue": False,
        "duplicate_credit_value": 250,
        "tech_requirements": [],
    }
    blueprint = session.get(MasterBlueprint, "mobile_suit:test_gm")
    assert blueprint is not None
    assert blueprint.is_standard_issue is False
    assert blueprint.duplicate_credit_value == 250


def test_create_negative_duplicate_credit_value_returns_422(client_admin):
    """作成時に換金額へ負の値を指定すると 422 が返ること."""
    payload = {
        **SAMPLE_MS,
        "blueprint": {"is_standard_issue": True, "duplicate_credit_value": -10},
    }
    response = client_admin.post(
        "/api/admin/mobile-suits", json=payload, headers=HEADERS
    )

    assert response.status_code == status.HTTP_422_UNPROCESSABLE_ENTITY


def test_update_master_mobile_suit_blueprint(client_admin, session):
    """PUT で設計図設定を更新できること."""
    from app.models.models import MasterBlueprint

    client_admin.post("/api/admin/mobile-suits", json=SAMPLE_MS, headers=HEADERS)

    response = client_admin.put(
        "/api/admin/mobile-suits/test_gm",
        json={"blueprint": {"is_standard_issue": False, "duplicate_credit_value": 0}},
        headers=HEADERS,
    )

    assert response.status_code == status.HTTP_200_OK
    assert response.json()["blueprint"] == {
        "is_standard_issue": False,
        "duplicate_credit_value": 0,
        "tech_requirements": [],
    }
    session.expire_all()
    blueprint = session.get(MasterBlueprint, "mobile_suit:test_gm")
    assert blueprint is not None
    assert blueprint.is_standard_issue is False
    assert blueprint.duplicate_credit_value == 0


def test_update_price_does_not_change_duplicate_credit_value(client_admin):
    """価格を変更しても換金額は変わらないこと."""
    client_admin.post("/api/admin/mobile-suits", json=SAMPLE_MS, headers=HEADERS)

    response = client_admin.put(
        "/api/admin/mobile-suits/test_gm",
        json={"price": 9000},
        headers=HEADERS,
    )

    assert response.json()["blueprint"]["duplicate_credit_value"] == 100


def test_update_creates_missing_blueprint(client_admin, session):
    """設計図マスターが無い機体を保存すると、設計図マスターが作成されること."""
    from app.models.models import MasterBlueprint

    client_admin.post("/api/admin/mobile-suits", json=SAMPLE_MS, headers=HEADERS)
    session.delete(session.get(MasterBlueprint, "mobile_suit:test_gm"))
    session.commit()

    client_admin.put(
        "/api/admin/mobile-suits/test_gm",
        json={"blueprint": {"is_standard_issue": False, "duplicate_credit_value": 70}},
        headers=HEADERS,
    )

    session.expire_all()
    blueprint = session.get(MasterBlueprint, "mobile_suit:test_gm")
    assert blueprint is not None
    assert blueprint.is_standard_issue is False
    assert blueprint.duplicate_credit_value == 70


def test_create_and_update_keep_terrain_adaptability(client_admin):
    """地形適正を登録でき、地形適正を含まない specs の更新では消えないこと."""
    terrain = {"SPACE": "S", "FOREST": "B"}
    payload = {
        **SAMPLE_MS,
        "specs": {**SAMPLE_MS["specs"], "terrain_adaptability": terrain},
    }
    response = client_admin.post(
        "/api/admin/mobile-suits", json=payload, headers=HEADERS
    )
    assert response.status_code == status.HTTP_201_CREATED
    assert response.json()["specs"]["terrain_adaptability"] == terrain

    response = client_admin.put(
        "/api/admin/mobile-suits/test_gm",
        json={"specs": {**SAMPLE_MS["specs"], "max_hp": 900}},
        headers=HEADERS,
    )
    assert response.status_code == status.HTTP_200_OK

    listed = client_admin.get("/api/admin/mobile-suits", headers=HEADERS).json()
    test_gm = next(ms for ms in listed if ms["id"] == "test_gm")
    assert test_gm["specs"]["max_hp"] == 900
    assert test_gm["specs"]["terrain_adaptability"] == terrain


def test_create_invalid_terrain_grade_returns_422(client_admin):
    """地形適正に S/A/B/C/D 以外のランクを指定すると 422 が返ること."""
    payload = {
        **SAMPLE_MS,
        "specs": {**SAMPLE_MS["specs"], "terrain_adaptability": {"FOREST": "X"}},
    }
    response = client_admin.post(
        "/api/admin/mobile-suits", json=payload, headers=HEADERS
    )
    assert response.status_code == status.HTTP_422_UNPROCESSABLE_ENTITY


def test_create_defaults_en(client_admin):
    """EN を指定せずに登録すると、MobileSuit と同じ既定値になること."""
    response = client_admin.post(
        "/api/admin/mobile-suits", json=SAMPLE_MS, headers=HEADERS
    )
    assert response.status_code == status.HTTP_201_CREATED
    specs = response.json()["specs"]
    assert specs["max_en"] == 1000
    assert specs["en_recovery"] == 100


def test_create_and_update_en(client_admin):
    """EN を登録でき、EN を含まない specs の更新では変わらないこと."""
    payload = {
        **SAMPLE_MS,
        "specs": {**SAMPLE_MS["specs"], "max_en": 1200, "en_recovery": 40},
    }
    response = client_admin.post(
        "/api/admin/mobile-suits", json=payload, headers=HEADERS
    )
    assert response.status_code == status.HTTP_201_CREATED
    assert response.json()["specs"]["en_recovery"] == 40

    response = client_admin.put(
        "/api/admin/mobile-suits/test_gm",
        json={"specs": {**SAMPLE_MS["specs"], "max_hp": 900}},
        headers=HEADERS,
    )
    assert response.status_code == status.HTTP_200_OK

    response = client_admin.put(
        "/api/admin/mobile-suits/test_gm",
        json={"specs": {**SAMPLE_MS["specs"], "max_hp": 900, "en_recovery": 30}},
        headers=HEADERS,
    )
    assert response.status_code == status.HTTP_200_OK

    listed = client_admin.get("/api/admin/mobile-suits", headers=HEADERS).json()
    test_gm = next(ms for ms in listed if ms["id"] == "test_gm")
    assert test_gm["specs"]["max_hp"] == 900
    assert test_gm["specs"]["max_en"] == 1200
    assert test_gm["specs"]["en_recovery"] == 30


def test_create_negative_en_recovery_returns_422(client_admin):
    """EN 回復量が負なら 422 が返ること."""
    payload = {
        **SAMPLE_MS,
        "specs": {**SAMPLE_MS["specs"], "en_recovery": -1},
    }
    response = client_admin.post(
        "/api/admin/mobile-suits", json=payload, headers=HEADERS
    )
    assert response.status_code == status.HTTP_422_UNPROCESSABLE_ENTITY


# ===================== 練習機 =====================

SAMPLE_TRAINER = {
    **SAMPLE_MS,
    "id": "test_trainer",
    "name": "Test Trainer",
    "price": 0,
    "is_trainer": True,
    "starter_faction": "FEDERATION",
}


def test_list_master_mobile_suits_includes_trainers(client_admin):
    """一覧に練習機フラグ・配る勢力が含まれ、練習機の設計図は null であること."""
    response = client_admin.get("/api/admin/mobile-suits", headers=HEADERS)
    data = {ms["id"]: ms for ms in response.json()}
    assert data["gm_trainer"]["is_trainer"] is True
    assert data["gm_trainer"]["starter_faction"] == "FEDERATION"
    assert data["gm_trainer"]["blueprint"] is None
    assert data["zaku_ii"]["is_trainer"] is False
    assert data["zaku_ii"]["starter_faction"] is None
    assert data["zaku_ii"]["blueprint"] is not None


def test_create_trainer_does_not_create_blueprint(client_admin, session):
    """練習機を作っても設計図マスターを作らないこと."""
    from app.models.models import MasterBlueprint

    response = client_admin.post(
        "/api/admin/mobile-suits", json=SAMPLE_TRAINER, headers=HEADERS
    )
    assert response.status_code == status.HTTP_201_CREATED
    assert response.json()["blueprint"] is None
    assert session.get(MasterBlueprint, "mobile_suit:test_trainer") is None


def test_create_trainer_takes_over_starter_faction(client_admin, session):
    """配る勢力を設定すると、同じ勢力に配っていた練習機から勢力が外れること."""
    from app.core.gamedata import get_starter_kit_by_faction
    from app.models.models import MasterMobileSuit

    response = client_admin.post(
        "/api/admin/mobile-suits", json=SAMPLE_TRAINER, headers=HEADERS
    )
    assert response.status_code == status.HTTP_201_CREATED

    session.expire_all()
    assert session.get(MasterMobileSuit, "gm_trainer").starter_faction is None
    assert get_starter_kit_by_faction(session, "FEDERATION").id == "test_trainer"
    assert get_starter_kit_by_faction(session, "ZEON").id == "zaku_ii_trainer"


def test_update_trainer_starter_faction(client_admin, session):
    """練習機の配る勢力を変更・解除できること."""
    from app.core.gamedata import get_starter_kit_by_faction

    response = client_admin.put(
        "/api/admin/mobile-suits/gm_trainer",
        json={"starter_faction": "ZEON"},
        headers=HEADERS,
    )
    assert response.status_code == status.HTTP_200_OK
    assert response.json()["starter_faction"] == "ZEON"
    session.expire_all()
    assert get_starter_kit_by_faction(session, "ZEON").id == "gm_trainer"
    assert get_starter_kit_by_faction(session, "FEDERATION") is None

    response = client_admin.put(
        "/api/admin/mobile-suits/gm_trainer",
        json={"starter_faction": None},
        headers=HEADERS,
    )
    assert response.status_code == status.HTTP_200_OK
    assert response.json()["starter_faction"] is None


def test_update_trainer_specs_does_not_create_blueprint(client_admin, session):
    """練習機のスペックを更新しても設計図マスターを作らないこと."""
    from app.models.models import MasterBlueprint

    response = client_admin.put(
        "/api/admin/mobile-suits/gm_trainer",
        json={
            "specs": {**SAMPLE_MS["specs"], "max_en": 300, "en_recovery": 15},
            "blueprint": {"is_standard_issue": False},
        },
        headers=HEADERS,
    )
    assert response.status_code == status.HTTP_200_OK
    data = response.json()
    assert data["specs"]["max_en"] == 300
    assert data["specs"]["en_recovery"] == 15
    assert data["blueprint"] is None
    assert session.get(MasterBlueprint, "mobile_suit:gm_trainer") is None


@pytest.mark.parametrize(
    "payload",
    [
        {**SAMPLE_MS, "id": "test_not_trainer", "starter_faction": "FEDERATION"},
        {**SAMPLE_TRAINER, "starter_faction": "NEUTRAL"},
    ],
)
def test_create_invalid_starter_faction_returns_422(client_admin, payload):
    """練習機ではない機体や不正な勢力に配る勢力を設定すると 422 になること."""
    response = client_admin.post(
        "/api/admin/mobile-suits", json=payload, headers=HEADERS
    )
    assert response.status_code == 422


def test_update_starter_faction_on_non_trainer_returns_422(client_admin):
    """練習機ではない機体に配る勢力を設定すると 422 になること."""
    response = client_admin.put(
        "/api/admin/mobile-suits/zaku_ii",
        json={"starter_faction": "ZEON"},
        headers=HEADERS,
    )
    assert response.status_code == 422


def test_max_speed_is_saved_and_defaults_to_80(client_admin):
    """最高速度を登録でき、省略すると既定値、0 以下は 422 になること."""
    url = "/api/admin/mobile-suits"
    created = client_admin.post(url, json=SAMPLE_MS, headers=HEADERS)
    assert created.json()["specs"]["max_speed"] == 80.0

    for speed, expected in ((95.0, status.HTTP_200_OK), (0, 422)):
        response = client_admin.put(
            f"{url}/test_gm",
            json={"specs": {**SAMPLE_MS["specs"], "max_speed": speed}},
            headers=HEADERS,
        )
        assert response.status_code == expected

    listed = client_admin.get(url, headers=HEADERS).json()
    test_gm = next(ms for ms in listed if ms["id"] == "test_gm")
    assert test_gm["specs"]["max_speed"] == 95.0
